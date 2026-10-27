import type { NextRequest } from "next/server";
import { ArtistResubmitRequestSchema } from "@atelier/contracts";
import { findArtist, resubmitArtist, updateArtistProfile } from "@/lib/gateway/clients/artwork.client";
import { ServiceClientError } from "@/lib/gateway/http-client";
import { getAuthUser, requireRole } from "@/lib/server/auth";
import { json, errorResponse } from "@/lib/server/respond";

const TIMEOUT_MS = 8000;

/**
 * A rejected artist fixes the profile and sends it back: the bio / portfolio changes (if any) are saved first, then the
 * profile goes from rejected to pending with the artist's message. Only the artist's own profile; the service refuses
 * anything that is not currently rejected.
 */
export async function POST(request: NextRequest) {
  const user = await getAuthUser(request);
  const roleError = requireRole(user, ["artist"]);
  if (roleError || !user) return errorResponse(roleError ?? "Unauthorized", user ? 403 : 401);
  if (!user.artistId) return errorResponse("No artist profile for this account", 403);

  const body = await request.json().catch(() => null);
  const parsed = ArtistResubmitRequestSchema.safeParse(body);
  if (!parsed.success) return errorResponse("Write a message of 1 to 1000 characters", 400);
  const profile: Record<string, string> = {};
  if (typeof body.bio === "string") profile.bio = body.bio;
  if (typeof body.portfolioUrl === "string") profile.portfolioUrl = body.portfolioUrl;

  try {
    // Checked here as well, before anything is saved: a profile that is not rejected must not be edited through this route.
    const current = await findArtist(user.artistId);
    if (current?.verificationStatus !== "rejected") return errorResponse("Only a rejected profile can be resubmitted", 409);
    if (Object.keys(profile).length > 0) await updateArtistProfile(user.artistId, profile, user, { timeoutMs: TIMEOUT_MS });
    return json(await resubmitArtist(user.artistId, parsed.data.message, user, { timeoutMs: TIMEOUT_MS }));
  } catch (error) {
    // A 4xx is the service's own answer (an invalid URL, "not rejected"): pass it on. Anything else is a hiccup.
    if (error instanceof ServiceClientError && error.status >= 400 && error.status < 500) return errorResponse(error.message, error.status);
    return errorResponse("Couldn't send your profile for review right now. Please try again.", 502);
  }
}
