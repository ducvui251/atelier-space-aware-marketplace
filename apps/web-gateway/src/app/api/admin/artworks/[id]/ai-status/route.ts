import type { NextRequest } from "next/server";
import { z } from "zod";
import { setArtworkAiStatus } from "@/lib/gateway/clients/artwork.client";
import { ServiceClientError } from "@/lib/gateway/http-client";
import { getAuthUser, requireRole } from "@/lib/server/auth";
import { errorResponse, json } from "@/lib/server/respond";

/** What an admin may decide straight from an artwork: a dispute is decided through its complaint instead. */
const DecisionSchema = z.object({ status: z.enum(["confirmed_ai", "cleared", "clean"]) });

/**
 * An admin settles the AI label of one work: keep it as AI-generated, clear it as made by hand, or accept a prompt
 * that the check doubted. The artwork service refuses a decision the work's current state does not allow (409).
 */
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const user = await getAuthUser(request);
  const roleError = requireRole(user, ["admin"]);
  if (roleError || !user) return errorResponse(roleError ?? "Unauthorized", user ? 403 : 401);
  const parsed = DecisionSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return errorResponse("status must be 'confirmed_ai', 'cleared' or 'clean'", 400);
  const { id } = await params;
  try {
    return json(await setArtworkAiStatus(id, { status: parsed.data.status, reviewerId: user.id }));
  } catch (error) {
    if (error instanceof ServiceClientError && error.status === 404) return errorResponse("Artwork not found", 404);
    if (error instanceof ServiceClientError && error.status === 409) return errorResponse("This artwork is not waiting for that decision", 409);
    return errorResponse("The decision could not be saved. Try again.", 502);
  }
}
