import type { Actor } from "@atelier/config/principal";
import type { CheckoutClientRequest, Order, ShippingQuote, StripeWebhookRelay } from "@atelier/contracts";
import { requestService } from "../http-client";

export async function checkout(authUserId: string, input: CheckoutClientRequest, idempotencyKey: string, actor: Actor) {
  return requestService<{ orders: Order[]; checkoutUrl?: string }>("commerce", "/v1/commerce/checkout", {
    actor,
    method: "POST",
    body: { buyerId: authUserId, ...input },
    headers: { "idempotency-key": idempotencyKey },
    timeoutMs: 10_000,
  });
}

export async function confirmCheckoutSession(sessionId: string, actor: Actor) {
  return requestService<{ orders: Order[] }>("commerce", "/v1/commerce/checkout/confirm", {
    actor,
    method: "POST",
    body: { sessionId },
    timeoutMs: 10_000,
  });
}

/** DEMO ONLY (commerce answers 404 unless DEMO_PAY_BASE_URL is set). */
export async function getDemoPayment(code: string) {
  return requestService<{ code: string; amountVnd: number; status: "open" | "completed" | "expired" }>("commerce", `/v1/commerce/payments/demo?code=${encodeURIComponent(code)}`, { method: "GET", timeoutMs: 10_000 });
}

export async function settleDemoPayment(code: string, action: "confirm" | "cancel") {
  return requestService<{ success: true; matched: boolean }>("commerce", "/v1/commerce/payments/demo", { method: "POST", body: { code, action }, timeoutMs: 10_000 });
}

export async function getBankSession(sessionId: string, actor: Actor) {
  return requestService<{ bank: string; account: string; code: string; amountVnd: number; qrUrl: string; expiresAt: string; status: "open" | "completed" | "expired"; demoPayUrl?: string }>("commerce", `/v1/commerce/checkout/bank-session?sessionId=${encodeURIComponent(sessionId)}`, {
    actor,
    method: "GET",
    timeoutMs: 10_000,
  });
}

export async function cancelCheckoutSession(sessionId: string, buyerId: string, actor: Actor) {
  return requestService<{ cancelled: boolean }>("commerce", "/v1/commerce/checkout/cancel", {
    actor,
    method: "POST",
    body: { sessionId, buyerId },
    timeoutMs: 10_000,
  });
}

export async function getShippingQuote(artworkIds: string[], buyerPostalCode: string, buyerCountry: string) {
  return requestService<ShippingQuote>("commerce", "/v1/commerce/shipping/quote", {
    method: "POST",
    body: { artworkIds, buyerPostalCode, buyerCountry },
    timeoutMs: 8_000,
  });
}

/** MoMo IPN: relayed untouched, Commerce verifies the HMAC signature. */
export async function relayMomoIpn(body: Record<string, unknown>) {
  return requestService<{ received: true }>("commerce", "/v1/commerce/payments/momo-ipn", { method: "POST", body, timeoutMs: 10_000 });
}

/** SePay bank-transfer webhook: the Authorization header travels with it, Commerce checks the API key. */
export async function relaySepayWebhook(payload: Record<string, unknown>, authorization: string | undefined) {
  return requestService<{ success: true; matched: boolean }>("commerce", "/v1/commerce/payments/sepay-webhook", { method: "POST", body: { authorization, payload }, timeoutMs: 10_000 });
}

/** Phase 6, G-04 — relays an already signature-verified Stripe event. */
export async function relayStripeWebhook(event: StripeWebhookRelay) {
  return requestService<{ received: true; duplicate?: boolean }>("commerce", "/v1/commerce/payments/webhook", {
    method: "POST",
    body: event,
    timeoutMs: 10_000,
  });
}
