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

/** Phase 6, G-04 — relays an already signature-verified Stripe event. */
export async function relayStripeWebhook(event: StripeWebhookRelay) {
  return requestService<{ received: true; duplicate?: boolean }>("commerce", "/v1/commerce/payments/webhook", {
    method: "POST",
    body: event,
    timeoutMs: 10_000,
  });
}
