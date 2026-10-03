import { randomUUID } from "node:crypto";
import type { NextRequest } from "next/server";
import { getAuthUser, requireRole } from "@/lib/server/auth";
import { json, errorResponse } from "@/lib/server/respond";
import { getArtworkViewLog } from "@/lib/gateway/clients/recommendation.client";

/** When one of the artist's artworks was viewed (anonymous timestamps). */
export async function GET(request: NextRequest, { params }: { params: Promise<{ artworkId: string }> }) {
  const user = await getAuthUser(request);
  const roleError = requireRole(user, ["artist"]);
  if (roleError) return errorResponse(roleError, user ? 403 : 401);
  if (!user!.artistId) return errorResponse("No artist profile for this account", 403);
  const { artworkId } = await params;
  const { searchParams } = new URL(request.url);
  const from = searchParams.get("from") ?? "";
  const to = searchParams.get("to") ?? "";
  try {
    return json(await getArtworkViewLog(user!.artistId, artworkId, { from, to }, 3000, randomUUID()));
  } catch {
    return errorResponse("View log is unavailable", 503);
  }
}
