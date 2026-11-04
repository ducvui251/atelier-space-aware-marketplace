import type { NextRequest } from "next/server";
import { ArtistArtworkListQuerySchema } from "@atelier/contracts";
import { listArtistArtworks, createArtwork } from "@/lib/gateway/clients/artwork.client";
import { getAuthUser, requireRole } from "@/lib/server/auth";
import { json, errorResponse } from "@/lib/server/respond";
import { ServiceClientError } from "@/lib/gateway/http-client";
import { applyAiIntake } from "@/lib/server/ai-intake";

export async function GET(request: NextRequest) {
  const user = await getAuthUser(request);
  const roleError = requireRole(user, ["artist"]);
  if (roleError) return errorResponse(roleError, user ? 403 : 401);
  if (!user!.artistId) return errorResponse("No artist profile for this account", 403);
  const parsed = ArtistArtworkListQuerySchema.omit({ artistId: true }).safeParse(
    Object.fromEntries(request.nextUrl.searchParams.entries()),
  );
  if (!parsed.success) return errorResponse("Invalid artist artwork pagination", 400);
  const result = await listArtistArtworks(user!.artistId, parsed.data);
  return json(result);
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
