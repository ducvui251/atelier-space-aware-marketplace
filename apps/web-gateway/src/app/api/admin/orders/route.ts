import type { NextRequest } from "next/server";
import { getAdminArtworks, getAdminOrders } from "@/lib/gateway/clients/admin.client";
import { getAuthUser, requireRole } from "@/lib/server/auth";
import { json, errorResponse } from "@/lib/server/respond";

export async function GET(request: NextRequest) {
  const user = await getAuthUser(request);
  const roleError = requireRole(user, ["admin"]);
  if (roleError) return errorResponse(roleError, user ? 403 : 401);

  const params = request.nextUrl.searchParams;
  const status = params.get("status") ?? undefined;
  const page = Number(params.get("page") ?? "1") || 1;
  const limit = Number(params.get("limit") ?? "25") || 25;
  const q = params.get("q")?.trim() || undefined;
  if (q && q.length > 100) return errorResponse("The search text is too long (100 characters max)", 400);

  // Order rows hold the buyer's name and the order id; an artwork's title lives in another service, so the artworks
  // whose title matches are resolved here and the orders for them are matched too. The lookup is a courtesy: if it fails
  // the search still finds orders by id and buyer.
  let artworkIds: string[] | undefined;
  if (q) {
    try {
      artworkIds = (await getAdminArtworks({ q, page: 1, limit: 100 })).items.map((artwork) => artwork.id);
    } catch {
      artworkIds = [];
    }
  }

  return json(await getAdminOrders({ status, q, artworkIds, from: params.get("from") ?? undefined, to: params.get("to") ?? undefined, page, limit }));
}
