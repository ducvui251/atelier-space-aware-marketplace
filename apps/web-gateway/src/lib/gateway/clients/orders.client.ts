import type { Actor } from "@atelier/config/principal";
import type { Order, Shipment, ShipmentTracking } from "@atelier/contracts";
import { requestService } from "../http-client";

export async function listOrders(authUserId: string) {
  return requestService<{ items: (Order & { shipment: Shipment | null })[]; total: number }>("commerce", `/v1/commerce/orders?buyerId=${encodeURIComponent(authUserId)}`);
}
export async function listArtistOrders(artistId: string, paymentFilter?: "received" | "pendingPayment" | "refunded") {
  const params = new URLSearchParams({ artistId, ...(paymentFilter ? { paymentFilter } : {}) });
  return requestService<{ items: unknown[]; total: number }>("commerce", `/v1/commerce/artist-orders?${params}`);
}
export async function shipOrder(orderId: string, artistId: string, input: Record<string, unknown>, actor: Actor) { return requestService<Record<string, unknown>>("commerce", `/v1/commerce/orders/${encodeURIComponent(orderId)}/ship`, { actor, method: "POST", body: { ...input, artistId } }); }
export async function confirmReceived(orderId: string, buyerId: string, actor: Actor) { return requestService<Record<string, unknown>>("commerce", `/v1/commerce/orders/${encodeURIComponent(orderId)}/confirm-received`, { actor, method: "POST", body: { buyerId } }); }
export async function requestReturn(orderId: string, buyerId: string, reason: string, actor: Actor) { return requestService<Record<string, unknown>>("commerce", `/v1/commerce/orders/${encodeURIComponent(orderId)}/returns`, { actor, method: "POST", body: { buyerId, reason } }); }
export async function saveReview(orderId: string, buyerId: string, input: Record<string, unknown>, actor: Actor) { return requestService<Record<string, unknown>>("commerce", `/v1/commerce/orders/${encodeURIComponent(orderId)}/reviews`, { actor, method: "POST", body: { ...input, buyerId } }); }
export async function resumeCheckout(orderId: string, buyerId: string) { return requestService<{ checkoutUrl: string }>("commerce", `/v1/commerce/orders/${encodeURIComponent(orderId)}/resume-checkout?buyerId=${encodeURIComponent(buyerId)}`); }
export async function getOrderTrackingAsBuyer(orderId: string, buyerId: string) { return requestService<ShipmentTracking>("commerce", `/v1/commerce/orders/${encodeURIComponent(orderId)}/tracking?buyerId=${encodeURIComponent(buyerId)}`); }
export async function getOrderTrackingAsArtist(orderId: string, artistId: string) { return requestService<ShipmentTracking>("commerce", `/v1/commerce/orders/${encodeURIComponent(orderId)}/tracking?artistId=${encodeURIComponent(artistId)}`); }
