import type { NextRequest } from "next/server";
import { reviewArtist } from "@/lib/gateway/clients/verification.client";
import { findArtist } from "@/lib/gateway/clients/artwork.client";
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
    const result = await reviewArtist(id, body);
    // The decision reaches the artist read model through an event; answer once the list would show it (see await-projection).
    await awaitProjection(() => findArtist(id), (artist) => artist?.verificationStatus === body.status);
    return json(result);
  } catch { return errorResponse("Artist verification failed", 409); }
}
