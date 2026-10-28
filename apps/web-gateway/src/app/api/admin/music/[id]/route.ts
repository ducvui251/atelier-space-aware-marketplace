import { rm } from "node:fs/promises";
import type { NextRequest } from "next/server";
import { deleteMusicTrack } from "@/lib/gateway/clients/admin.client";
import { isTrackId, trackFilePath } from "@/lib/music/track-files";
import { getAuthUser, requireRole } from "@/lib/server/auth";
import { errorResponse, json } from "@/lib/server/respond";
import { serviceErrorResponse } from "@/lib/server/service-error";

export const runtime = "nodejs";

export async function DELETE(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const user = await getAuthUser(request);
  const roleError = requireRole(user, ["admin"]);
  if (roleError) return errorResponse(roleError, user ? 403 : 401);
  const { id } = await params;
  if (!isTrackId(id)) return errorResponse("Track not found", 404);
  try {
    const { removed } = await deleteMusicTrack(id);
    if (!removed) return errorResponse("Track not found", 404);
  } catch (error) {
    return serviceErrorResponse(error);
  }
  await rm(trackFilePath(id), { force: true });
  return json({ removed: true });
}
