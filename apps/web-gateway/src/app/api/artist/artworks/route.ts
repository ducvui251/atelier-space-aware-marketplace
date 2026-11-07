import type { NextRequest } from "next/server";
import { ArtistArtworkListQuerySchema } from "@atelier/contracts";
import { listArtistArtworks, createArtwork } from "@/lib/gateway/clients/artwork.client";
import { getAuthUser, requireRole } from "@/lib/server/auth";
import { json, errorResponse } from "@/lib/server/respond";
import { ServiceClientError } from "@/lib/gateway/http-client";
import { applyAiIntake } from "@/lib/server/ai-intake";
import { exhibitionsByArtwork } from "@/lib/server/artwork-exhibitions";
import { TooManyPlacedError, artistPlacedArtworkIds } from "@/lib/server/artist-placed-ids";

export async function GET(request: NextRequest) {
  const user = await getAuthUser(request);
  const roleError = requireRole(user, ["artist"]);
  if (roleError) return errorResponse(roleError, user ? 403 : 401);
  if (!user!.artistId) return errorResponse("No artist profile for this account", 403);
  // placedIds is never taken from the browser: the gateway works it out from the exhibitions
  const parsed = ArtistArtworkListQuerySchema.omit({ artistId: true, placedIds: true }).safeParse(
    Object.fromEntries(request.nextUrl.searchParams.entries()),
  );
  if (!parsed.success) return errorResponse("Invalid artist artwork pagination", 400);
  let placedIds: string[] | undefined;
  if (parsed.data.placement) {
    try {
      placedIds = await artistPlacedArtworkIds(user!.artistId);
    } catch (error) {
      if (error instanceof TooManyPlacedError) return errorResponse(error.message, 400);
      return errorResponse("Couldn't check which of your works are in exhibitions. Try again.", 503);
    }
  }
  const result = await listArtistArtworks(user!.artistId, placedIds ? { ...parsed.data, placedIds } : parsed.data);
  const exhibitions = await exhibitionsByArtwork(result.items.map((item) => item.id));
  return json(exhibitions ? { ...result, exhibitionsByArtwork: exhibitions } : result);
}

export async function POST(request: NextRequest) {
  const user = await getAuthUser(request);
  const roleError = requireRole(user, ["artist"]);
  if (roleError) return errorResponse(roleError, user ? 403 : 401);
  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object") return errorResponse("A JSON body is required", 400);
  // Detector results come only from the signed upload token, never from the browser's own fields.
  const input = await applyAiIntake(body as Record<string, unknown>);
  try { return json(await createArtwork({ ...input, artistId: user!.artistId }, user!), 201); }
  catch (error) {
    if (error instanceof ServiceClientError && (error.status === 403 || error.status === 400)) {
      return errorResponse(error.message, error.status);
    }
    return errorResponse("Artwork could not be created", 409);
  }
}
