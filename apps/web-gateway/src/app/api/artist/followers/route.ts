import { randomUUID } from "node:crypto";
import type { NextRequest } from "next/server";
import { getAuthUser, requireRole } from "@/lib/server/auth";
import { json, errorResponse } from "@/lib/server/respond";
import { getAccountNames, getArtistFollowers } from "@/lib/gateway/clients/recommendation.client";
import { listArtistOrders } from "@/lib/gateway/clients/orders.client";

const TIMEOUT_MS = 3000;

/**
 * Who follows the artist: name, since when, and whether they have bought
 * (paid/shipped/completed) from this artist. Names and purchases are
 * best-effort — the follower list still loads if either source is down.
 */
export async function GET(request: NextRequest) {
  const user = await getAuthUser(request);
  const roleError = requireRole(user, ["artist"]);
  if (roleError) return errorResponse(roleError, user ? 403 : 401);
  const artistId = user!.artistId;
  if (!artistId) return errorResponse("No artist profile for this account", 403);
  const { searchParams } = new URL(request.url);
  const range = { from: searchParams.get("from") ?? "", to: searchParams.get("to") ?? "" };
  const correlationId = randomUUID();

  let followers;
  try {
    followers = await getArtistFollowers(artistId, range, TIMEOUT_MS, correlationId);
  } catch {
    return errorResponse("Followers are unavailable", 503);
  }
  const ids = followers.items.map((f) => f.buyerId);
  const [names, orders] = await Promise.allSettled([
    ids.length ? getAccountNames(ids, TIMEOUT_MS, correlationId) : Promise.resolve({ items: [] }),
    listArtistOrders(artistId),
  ]);
  const nameById = new Map((names.status === "fulfilled" ? names.value.items : []).map((n) => [n.id, n.fullName]));
  // Purchases only (paid and beyond) — unpaid or cancelled checkouts are not a purchase.
  const purchases = new Map<string, { id: string; artworkId: string; totalAmount: number; currency: string; status: string; createdAt: string }[]>();
  if (orders.status === "fulfilled") {
    for (const o of orders.value.items as { id: string; buyerId: string; artworkId: string; totalAmount: number; currency: string; status: string; createdAt: string }[]) {
      if (!["paid", "shipped", "completed"].includes(o.status)) continue;
      const { buyerId, ...order } = o;
      purchases.set(buyerId, [...(purchases.get(buyerId) ?? []), order]);
    }
  }
  return json({
    total: followers.total,
    newInRange: followers.newInRange,
    items: followers.items.map((f) => ({ ...f, name: nameById.get(f.buyerId) ?? "ATELIER member", isCustomer: purchases.has(f.buyerId), orders: purchases.get(f.buyerId) ?? [] })),
  });
}
