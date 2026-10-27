import type { NextRequest } from "next/server";
import { deleteAdminArtwork, getAdminArtwork } from "@/lib/gateway/clients/admin.client";
import { ServiceClientError } from "@/lib/gateway/http-client";
import { getAuthUser, requireRole } from "@/lib/server/auth";
import { json, errorResponse } from "@/lib/server/respond";

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const user = await getAuthUser(request);
  const roleError = requireRole(user, ["admin"]);
  if (roleError) return errorResponse(roleError, user ? 403 : 401);

  const { id } = await params;
  try {
    return json(await getAdminArtwork(id));
  } catch {
    return errorResponse("Artwork not found", 404);
  }
}

/** Permanent removal. The admin service refuses an artwork that has orders or is being bought; its message says why. */
export async function DELETE(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const user = await getAuthUser(request);
  const roleError = requireRole(user, ["admin"]);
  if (roleError) return errorResponse(roleError, user ? 403 : 401);

  const { id } = await params;
  try {
    return json(await deleteAdminArtwork(id));
  } catch (error) {
    if (error instanceof ServiceClientError && (error.status === 404 || error.status === 409)) return errorResponse(error.message, error.status);
    return errorResponse("Couldn't delete the artwork right now. Please try again.", 502);
  }
}
