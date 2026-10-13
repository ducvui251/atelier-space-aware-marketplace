import type { NextRequest } from "next/server";
import { suspendAdminUser } from "@/lib/gateway/clients/admin.client";
import { getAuthUser, requireRole } from "@/lib/server/auth";
import { json, errorResponse } from "@/lib/server/respond";
import { ServiceClientError } from "@/lib/gateway/http-client";

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const user = await getAuthUser(request);
  const roleError = requireRole(user, ["admin"]);
  if (roleError || !user) return errorResponse(roleError ?? "Unauthorized", user ? 403 : 401);
  const body = await request.json().catch(() => null);
  const reason = typeof body?.reason === "string" ? body.reason.trim() : "";
  if (!reason) return errorResponse("A reason is required to suspend an account", 400);
  if (reason.length > 500) return errorResponse("The reason is too long (500 characters max)", 400);
  const { id } = await params;
  try {
    return json(await suspendAdminUser(id, { actorAuthUserId: user.id, reason }));
  } catch (error) {
    // 403 / 404 are the account service's own answer (an admin, yourself, an unknown account); anything else is a hiccup.
    const status = error instanceof ServiceClientError ? error.status : 502;
    if (status === 403 || status === 404) return errorResponse("That account can't be locked", status);
    return errorResponse("Couldn't update the account right now. Please try again.", 502);
  }
}
