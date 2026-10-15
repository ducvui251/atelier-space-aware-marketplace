import type { NextRequest } from "next/server";
import { ArtistProfileUpdateRequestSchema } from "@atelier/contracts";
import { updateArtistProfile } from "@/lib/gateway/clients/artwork.client";
import { ServiceClientError } from "@/lib/gateway/http-client";
import { getAuthUser, requireRole } from "@/lib/server/auth";
import { json, errorResponse } from "@/lib/server/respond";
import { isOwnedArtistAvatarUrl } from "@/lib/server/artist-avatar";

export async function PATCH(request: NextRequest) {
  const user = await getAuthUser(request);
  const roleError = requireRole(user, ["artist"]);
  if (roleError) return errorResponse(roleError, user ? 403 : 401);
  if (!user!.artistId) return errorResponse("No artist profile for this account", 403);

  const parsed = ArtistProfileUpdateRequestSchema.pick({ imageUrl: true }).required().safeParse(
    await request.json().catch(() => null),
  );
  if (!parsed.success) return errorResponse("A valid avatar imageUrl is required", 400);
  if (!isOwnedArtistAvatarUrl(parsed.data.imageUrl, user!.id)) {
    return errorResponse("imageUrl must be an image uploaded for this artist", 400);
  }

  try {
    const artist = await updateArtistProfile(user!.artistId, parsed.data, user!);
    return artist ? json({ artist }) : errorResponse("Artist profile not found", 404);
  } catch (error) {
    if (error instanceof ServiceClientError && error.status >= 400 && error.status < 500) {
      return errorResponse(error.message, error.status);
    }
    return errorResponse("Artist profile service is unavailable", 503);
  }
}
