import type { NextRequest } from "next/server";
import { reviewArtwork } from "@/lib/gateway/clients/verification.client";
import { findArtwork } from "@/lib/gateway/clients/artwork.client";
import { awaitProjection } from "@/lib/server/await-projection";
import { getAuthUser, requireRole } from "@/lib/server/auth";
import { json, errorResponse } from "@/lib/server/respond";

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const user = await getAuthUser(request);
  const roleError = requireRole(user, ["admin"]);
  if (roleError) return errorResponse(roleError, user ? 403 : 401);
  const body = await request.json().catch(() => null);
  if (body?.status !== "verified" && body?.status !== "rejected") return errorResponse("status must be 'verified' or 'rejected'", 400);
  if (body.status === "rejected" && !String(body.note ?? "").trim()) return errorResponse("note is required when rejecting", 400);
  const { id } = await params;
  try {
    const result = await reviewArtwork(id, { ...body, reviewerAuthUserId: user!.id });
    // The decision reaches the artwork read model through an event; answer once the list would show it (see await-projection).
    await awaitProjection(() => findArtwork(id, { timeoutMs: 2000 }), (artwork) => artwork?.verificationStatus === body.status);
    return json(result);
  } catch { return errorResponse("Artwork verification failed", 409); }
}
