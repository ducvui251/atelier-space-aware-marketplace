import type { NextRequest } from "next/server";
import { getAdminArtwork } from "@/lib/gateway/clients/admin.client";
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
