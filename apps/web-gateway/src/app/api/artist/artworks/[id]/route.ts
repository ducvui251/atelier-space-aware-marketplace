import type { NextRequest } from "next/server";
import { findArtwork, updateArtwork } from "@/lib/gateway/clients/artwork.client";
import { getAuthUser, requireRole } from "@/lib/server/auth";
import { json, errorResponse } from "@/lib/server/respond";
import { ServiceClientError } from "@/lib/gateway/http-client";
import { applyAiIntake } from "@/lib/server/ai-intake";

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const user = await getAuthUser(request);
  const roleError = requireRole(user, ["artist"]);
  if (roleError) return errorResponse(roleError, user ? 403 : 401);
  const { id } = await params;
  // Unlike /api/artworks/[id] (verified-only, for public buyers), the
  // artist's own edit flow must be able to fetch their pending/rejected
  // artwork — ownership is the only check that applies here.
  const artwork = await findArtwork(id);
  if (!artwork || artwork.artistId !== user!.artistId) return errorResponse("Artwork not found", 404);
  return json(artwork);
}

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const user = await getAuthUser(request);
  const roleError = requireRole(user, ["artist"]);
  if (roleError) return errorResponse(roleError, user ? 403 : 401);
  const { id } = await params;
  const existing = await findArtwork(id);
  if (!existing) return errorResponse("Artwork not found", 404);
  if (existing.artistId !== user!.artistId) return errorResponse("Forbidden", 403);
  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object") return errorResponse("A JSON body is required", 400);
  const input = await applyAiIntake(body as Record<string, unknown>, { trustedImageUrl: existing.imageUrl, existingMethod: existing.creationMethod, existingPrompt: existing.aiPrompt });
  try { return json(await updateArtwork(id, input, user!)); }
  catch (error) {
    // The service's own message ("Tell us the prompt you used") is meant for the artist.
    if (error instanceof ServiceClientError && error.status === 400) return errorResponse(error.message, 400);
    return errorResponse("Artwork could not be updated", 409);
  }
}
