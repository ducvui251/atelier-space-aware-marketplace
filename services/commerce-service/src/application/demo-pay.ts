import { handleSepayWebhook, type WebhookDeps, type WebhookResult } from "./payment-webhooks.ts";

/**
 * DEMO ONLY (on when DEMO_PAY_BASE_URL is set): the QR opens our own "bank" page on a phone, and its Confirm button
 * lands here. It goes through the SePay webhook path, so the same amount check and duplicate protection apply.
 */
export async function demoPayment(code: string, deps: WebhookDeps): Promise<{ code: string; amountVnd: number; status: "open" | "completed" | "expired" } | null> {
  if (!/^ATL[0-9A-F]{8}$/.test(code)) return null;
  return deps.tx(async (client) => {
    const session = await deps.getSession(`bank_${code}`, client);
    if (!session) return null;
    return { code, amountVnd: session.amountVnd ?? await deps.totalVnd(session.orderIds, client), status: session.status };
  });
}

/** The phone's "Cancel transaction": same as a failed payment, so the orders are cancelled and the artwork released. */
export async function cancelDemoPayment(code: string, deps: WebhookDeps): Promise<WebhookResult> {
  if (!/^ATL[0-9A-F]{8}$/.test(code)) return { status: 400, body: { error: "Unknown demo payment" } };
  let reservationIds: string[] = [];
  const found = await deps.tx(async (client) => {
    const session = await deps.getSession(`bank_${code}`, client);
    if (session?.status === "open") reservationIds = (await deps.fail(session.orderIds, client))?.reservationIds ?? [];
    return session;
  });
  if (!found) return { status: 400, body: { error: "Unknown demo payment" } };
  if (reservationIds.length) await deps.release(reservationIds);
  return { status: 200, body: { success: true, cancelled: found.status !== "completed" } };
}

export async function confirmDemoPayment(code: string, deps: WebhookDeps): Promise<WebhookResult> {
  const payment = await demoPayment(code, deps);
  if (!payment) return { status: 400, body: { error: "Unknown demo payment" } };
  if (payment.status !== "open") return { status: 200, body: { success: true, matched: payment.status === "completed" } };
  return handleSepayWebhook(
    { authorization: "Apikey demo", payload: { id: `demo-${code}`, transferType: "in", transferAmount: payment.amountVnd, content: code } },
    deps,
    { apiKey: "demo" },
  );
}
