import type { NextRequest } from "next/server";
import { renameBuyerRoom } from "@/lib/gateway/clients/room-preview.client";
import { ServiceClientError } from "@/lib/gateway/http-client";
import { getAuthUser } from "@/lib/server/auth";
import { json, errorResponse } from "@/lib/server/respond";

/** Renames one of the signed-in buyer's saved layouts. */
export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const user = await getAuthUser(request);
  if (!user) return errorResponse("Unauthorized", 401);

  const body = await request.json().catch(() => null);
  const name = typeof body?.name === "string" ? body.name.trim() : "";
  if (!name) return errorResponse("name is required", 400);

  const { id } = await params;
  try {
    return json(await renameBuyerRoom(id, user.id, name));
  } catch (error) {
    if (error instanceof ServiceClientError && error.status < 500) return errorResponse(error.message, error.status);
    return errorResponse("Couldn't rename this layout", 503);
  }
}
