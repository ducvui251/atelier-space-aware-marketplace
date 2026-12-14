import { createHmac, timingSafeEqual } from "node:crypto";

const IPN_SIGN_ORDER = ["accessKey", "amount", "extraData", "message", "orderId", "orderInfo", "orderType", "partnerCode", "payType", "requestId", "responseTime", "resultCode", "transId"];
const CREATE_SIGN_ORDER = ["accessKey", "amount", "extraData", "ipnUrl", "orderId", "orderInfo", "partnerCode", "redirectUrl", "requestId", "requestType"];

/** MoMo did not answer with its JSON (blocked, down, network): the buyer should be told to use another method, not see a generic failure. */
export class MomoUnavailableError extends Error {}

export function signMomo(fields: Record<string, string | number>, order: string[], secretKey: string): string {
  const raw = order.map((key) => `${key}=${fields[key]}`).join("&");
  return createHmac("sha256", secretKey).update(raw).digest("hex");
}

/** True only when the IPN's signature matches one we compute from its own fields with our secret. */
export function verifyMomoIpn(body: Record<string, unknown>, secretKey: string, accessKey: string): boolean {
  const signature = typeof body.signature === "string" ? body.signature : "";
  if (!signature) return false;
  const fields: Record<string, string | number> = { accessKey };
  for (const key of IPN_SIGN_ORDER) if (key !== "accessKey") fields[key] = body[key] === undefined || body[key] === null ? "" : (body[key] as string | number);
  const expected = Buffer.from(signMomo(fields, IPN_SIGN_ORDER, secretKey));
  const actual = Buffer.from(signature);
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

/** Where MoMo posts the IPN: MOMO_IPN_BASE_URL when set (a public tunnel while the site runs on localhost), else the gateway's own URL. */
export function momoIpnUrl(gatewayUrl: string, ipnBase = process.env.MOMO_IPN_BASE_URL): string {
  return `${(ipnBase || gatewayUrl).replace(/\/$/, "")}/api/webhooks/momo`;
}

export function momoConfig() {
  const partnerCode = process.env.MOMO_PARTNER_CODE;
  const accessKey = process.env.MOMO_ACCESS_KEY;
  const secretKey = process.env.MOMO_SECRET_KEY;
  if (!partnerCode || !accessKey || !secretKey) throw new Error("MoMo is not configured (MOMO_PARTNER_CODE, MOMO_ACCESS_KEY, MOMO_SECRET_KEY)");
  return { partnerCode, accessKey, secretKey, endpoint: (process.env.MOMO_ENDPOINT ?? "https://test-payment.momo.vn").replace(/\/$/, "") };
}

export async function createMomoPayment(input: { orderId: string; amountVnd: number; orderInfo: string; redirectUrl: string; ipnUrl: string; expireMinutes?: number }): Promise<{ payUrl: string }> {
  const { partnerCode, accessKey, secretKey, endpoint } = momoConfig();
  const fields = { accessKey, amount: input.amountVnd, extraData: "", ipnUrl: input.ipnUrl, orderId: input.orderId, orderInfo: input.orderInfo, partnerCode, redirectUrl: input.redirectUrl, requestId: input.orderId, requestType: "payWithMethod" };
  const signature = signMomo(fields, CREATE_SIGN_ORDER, secretKey);
  const { accessKey: _omit, ...rest } = fields;
  let response: Response;
  try {
    response = await fetch(`${endpoint}/v2/gateway/api/create`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ ...rest, lang: "vi", ...(input.expireMinutes ? { orderExpireTime: input.expireMinutes } : {}), signature }),
      signal: AbortSignal.timeout(10_000),
    });
  } catch (error) {
    throw new MomoUnavailableError(`MoMo is unreachable: ${String(error)}`);
  }
  const data = await response.json().catch(() => null) as { resultCode?: number; payUrl?: string; message?: string } | null;
  if (!data) throw new MomoUnavailableError(`MoMo answered HTTP ${response.status} without JSON`);
  if (data.resultCode !== 0 || !data.payUrl) throw new Error(`MoMo create failed: ${data.resultCode} ${data.message ?? ""}`);
  return { payUrl: data.payUrl };
}
