import type { NextRequest } from "next/server";
import { getAuthUser } from "@/lib/server/auth";
import { json, errorResponse } from "@/lib/server/respond";
import { addCartItem, getCart } from "@/lib/gateway/clients/commerce.client";
import { findArtwork } from "@/lib/gateway/clients/artwork.client";
import { ServiceClientError } from "@/lib/gateway/http-client";

export async function GET(request: NextRequest) {
  const user = await getAuthUser(request);
  if (!user) return errorResponse("Unauthorized", 401);
  if (user.role !== "buyer") return errorResponse("Forbidden: requires buyer role", 403);

  const { artworkIds } = await getCart(user.id);
  const items = (await Promise.all(artworkIds.map((id) => findArtwork(id, { pricing: "effective" })))).filter((a): a is NonNullable<typeof a> => Boolean(a));
  return json({ items, total: items.reduce((sum, a) => sum + a.price, 0) });
}

export async function POST(request: NextRequest) {
  const user = await getAuthUser(request);
  if (!user) return errorResponse("Unauthorized", 401);
  if (user.role !== "buyer") return errorResponse("Forbidden: requires buyer role", 403);

  const body = await request.json().catch(() => null);
  const artworkId = typeof body?.artworkId === "string" ? body.artworkId : "";
  if (!artworkId) return errorResponse("artworkId is required", 400);

  try { return json(await addCartItem(user.id, artworkId, user), 201); }
  catch (error) {
    if (error instanceof ServiceClientError && error.status < 500) {
      return errorResponse(error.message, error.status);
    }
    return errorResponse("Artwork could not be added to cart", 503);
  }
}
