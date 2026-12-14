import { verifyMomoIpn } from "../infrastructure/momo-client.ts";
import { matchSepayTransfer, verifySepayAuth, type SepayPayload } from "../infrastructure/sepay.ts";

export interface WebhookDeps {
  /** Runs `fn` in one DB transaction; the event record and the state change commit (or roll back) together. */
  tx: <T>(fn: (client: unknown) => Promise<T>) => Promise<T>;
  recordEvent: (id: string, type: string, payload: unknown, client: unknown) => Promise<boolean>;
  getSession: (key: string, client: unknown) => Promise<{ status: "open" | "completed" | "expired"; orderIds: string[]; amountVnd: number | null } | null>;
  /** Fallback total in whole VND from the orders, for sessions saved before amount_vnd existed. */
  totalVnd: (orderIds: string[], client: unknown) => Promise<number>;
  confirm: (key: string, client: unknown) => Promise<boolean>;
  fail: (orderIds: string[], client: unknown) => Promise<{ reservationIds: string[] } | null>;
  release: (reservationIds: string[]) => Promise<void>;
  syncInventory: (key: string) => Promise<void>;
  log: (level: "warn" | "error", message: string, meta?: Record<string, unknown>) => void;
}

export interface WebhookResult { status: number; body: Record<string, unknown>; }

async function runEffects(effects: (() => Promise<void>)[]): Promise<void> {
  await Promise.all(effects.map((effect) => effect()));
}

/** MoMo IPN: signed by MoMo, so it is verified here. Success needs resultCode 0 and the exact VND total. */
export async function handleMomoIpn(body: Record<string, unknown>, deps: WebhookDeps, cfg: { secretKey: string; accessKey: string }): Promise<WebhookResult> {
  if (!verifyMomoIpn(body, cfg.secretKey, cfg.accessKey)) return { status: 400, body: { error: "invalid signature" } };
  const key = String(body.orderId ?? "");
  if (!key.startsWith("momo_")) return { status: 400, body: { error: "unknown order" } };
  const effects: (() => Promise<void>)[] = [];
  const outcome = await deps.tx(async (client) => {
    if (!await deps.recordEvent(`momo:${key}:${body.transId ?? 0}:${body.resultCode}`, "ipn", body, client)) return "duplicate";
    const session = await deps.getSession(key, client);
    if (!session) throw new Error("Checkout session is not yet persisted"); // non-2xx: MoMo retries
    if (Number(body.resultCode) === 0) {
      // The reservation was released when the session expired, so reopening the order could sell the artwork twice: keep the evidence, refund by hand.
      if (session.status === "expired") {
        deps.log("error", "MoMo payment arrived after the checkout expired; needs a manual refund", { key, transId: body.transId, amount: body.amount });
        return "late_payment";
      }
      if (Number(body.amount) !== (session.amountVnd ?? await deps.totalVnd(session.orderIds, client))) {
        deps.log("error", "MoMo amount does not match the order total", { key, amount: body.amount });
        return "amount_mismatch";
      }
      if (await deps.confirm(key, client)) effects.push(() => deps.syncInventory(key));
      return "confirmed";
    }
    if (session.status === "open") {
      const failed = await deps.fail(session.orderIds, client);
      if (failed) effects.push(() => deps.release(failed.reservationIds));
    }
    return "failed";
  });
  await runEffects(effects);
  return { status: 200, body: { received: true, outcome } };
}

/** SePay webhook: authenticated by API key. Always 2xx once authenticated; `matched` says whether it paid an order. */
export async function handleSepayWebhook(input: { authorization?: string; payload: SepayPayload }, deps: WebhookDeps, cfg: { apiKey: string }): Promise<WebhookResult> {
  if (!verifySepayAuth(input.authorization, cfg.apiKey)) return { status: 401, body: { error: "unauthorized" } };
  const { payload } = input;
  const code = /ATL[0-9A-F]{8}/i.exec(`${payload.content ?? ""} ${payload.code ?? ""}`)?.[0]?.toUpperCase();
  if (!code) return { status: 200, body: { success: true, matched: false } };
  const key = `bank_${code}`;
  const effects: (() => Promise<void>)[] = [];
  const matched = await deps.tx(async (client) => {
    if (!await deps.recordEvent(`sepay:${payload.id}`, "transfer", payload, client)) return false;
    const session = await deps.getSession(key, client);
    if (!session || session.status === "completed") return false;
    if (session.status === "expired") {
      deps.log("error", "bank transfer arrived after the checkout expired; needs a manual refund", { key, transferId: payload.id, transferAmount: payload.transferAmount });
      return false;
    }
    const amountVnd = session.amountVnd ?? await deps.totalVnd(session.orderIds, client);
    if (!matchSepayTransfer(payload, { code, amountVnd })) {
      deps.log("warn", "bank transfer does not cover the order", { key, transferAmount: payload.transferAmount, amountVnd });
      return false;
    }
    if (await deps.confirm(key, client)) effects.push(() => deps.syncInventory(key));
    return true;
  });
  await runEffects(effects);
  return { status: 200, body: { success: true, matched } };
}
