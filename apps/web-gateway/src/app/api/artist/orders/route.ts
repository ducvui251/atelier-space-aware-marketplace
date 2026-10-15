import type { NextRequest } from "next/server";
import { listArtistOrders } from "@/lib/gateway/clients/orders.client";
import { getAuthUser, requireRole } from "@/lib/server/auth";
import { json, errorResponse } from "@/lib/server/respond";

export async function GET(request: NextRequest) {
  const user = await getAuthUser(request);
  const roleError = requireRole(user, ["artist"]);
  if (roleError) return errorResponse(roleError, user ? 403 : 401);
  const artistId = user?.artistId?.trim();
  if (!artistId) return errorResponse("Forbidden: artist profile is not mapped", 403);
  const rawFilter = new URL(request.url).searchParams.get("paymentFilter");
  const paymentFilter = rawFilter === "received" || rawFilter === "pendingPayment" || rawFilter === "refunded" ? rawFilter : undefined;
  try {
    return json(await listArtistOrders(artistId, paymentFilter));
  } catch {
    return errorResponse("Artist orders are temporarily unavailable. Please try again.", 503);
  }
}
