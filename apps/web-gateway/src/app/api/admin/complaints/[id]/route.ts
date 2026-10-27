import type { NextRequest } from "next/server";
import { getComplaintDetail } from "@/lib/gateway/clients/admin.client";
import { ServiceClientError } from "@/lib/gateway/http-client";
import { getAuthUser, requireRole } from "@/lib/server/auth";
import { json, errorResponse } from "@/lib/server/respond";

/** One complaint with the reporter, order, buyer, artwork and seller artist, for the admin popup. */
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const user = await getAuthUser(request);
  const roleError = requireRole(user, ["admin"]);
  if (roleError) return errorResponse(roleError, user ? 403 : 401);
  const { id } = await params;
  try {
    return json(await getComplaintDetail(id));
  } catch (error) {
    if (error instanceof ServiceClientError && error.status === 404) return errorResponse("Complaint not found", 404);
    return errorResponse("Couldn't load this complaint right now. Please try again.", 502);
  }
}
