import type { NextRequest } from "next/server";
import { createComplaint } from "@/lib/gateway/clients/admin.client";
import { findArtwork, setArtworkAiStatus } from "@/lib/gateway/clients/artwork.client";
import { ServiceClientError } from "@/lib/gateway/http-client";
import { getAuthUser, requireRole } from "@/lib/server/auth";
import { errorResponse, json } from "@/lib/server/respond";

/**
 * An artist contests the system's AI label on their own work ("this is not AI-generated"). It opens a dispute for an
 * admin and marks the work `disputed`; the work stays hung with an "under review" badge until the admin decides.
 */
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const user = await getAuthUser(request);
  const roleError = requireRole(user, ["artist"]);
  if (roleError) return errorResponse(roleError, user ? 403 : 401);
  const { id } = await params;
  const body = await request.json().catch(() => null);
  const reason = typeof body?.reason === "string" ? body.reason.trim() : "";
  if (reason.length < 10) return errorResponse("Tell us how you made this work (at least 10 characters)", 400);
  const evidenceUrl = typeof body?.evidenceUrl === "string" && body.evidenceUrl.trim() ? body.evidenceUrl.trim() : undefined;
  if (evidenceUrl && !/^https?:\/\//i.test(evidenceUrl)) return errorResponse("The evidence link must be a web address (http or https)", 400);

  const artwork = await findArtwork(id);
  // Only the owner may dispute, and only while the system's detection is what labels the work.
  if (!artwork || artwork.artistId !== user!.artistId) return errorResponse("Artwork not found", 404);
  if (artwork.aiDetectionStatus !== "detected") return errorResponse("This work is not waiting on an AI-label dispute", 409);

  try {
    await createComplaint({ reporterId: user!.id, artworkId: id, reason, evidenceUrl, kind: "ai_flag_dispute", aiScore: artwork.aiScore, aiModel: artwork.aiModel });
    return json(await setArtworkAiStatus(id, { status: "disputed" }), 201);
  } catch (error) {
    if (error instanceof ServiceClientError && error.status === 409) return errorResponse("This work is already under review", 409);
    return errorResponse("The dispute could not be submitted. Please try again.", 502);
  }
}
