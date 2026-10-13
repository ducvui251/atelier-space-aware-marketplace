import type { NextRequest } from "next/server";
import { reactivateAdminUser } from "@/lib/gateway/clients/admin.client";
import { getAuthUser, requireRole } from "@/lib/server/auth";
import { json, errorResponse } from "@/lib/server/respond";
import { ServiceClientError } from "@/lib/gateway/http-client";

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const user = await getAuthUser(request);
  const roleError = requireRole(user, ["admin"]);
  if (roleError || !user) return errorResponse(roleError ?? "Unauthorized", user ? 403 : 401);
  const { id } = await params;
  try {
    return json(await reactivateAdminUser(id, { actorAuthUserId: user.id }));
  } catch (error) {
    const status = error instanceof ServiceClientError ? error.status : 502;
    if (status === 403 || status === 404) return errorResponse("That account can't be unlocked", status);
    return errorResponse("Couldn't update the account right now. Please try again.", 502);
  }
}
