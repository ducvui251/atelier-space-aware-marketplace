import type { NextRequest } from "next/server";
import { cancelAdminOrder } from "@/lib/gateway/clients/admin.client";
import { getAuthUser, requireRole } from "@/lib/server/auth";
import { json, errorResponse } from "@/lib/server/respond";
import { orderActionFailure } from "@/lib/server/order-action-failure";

/** Cancels an unpaid order whose payment window is over. */
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const user = await getAuthUser(request);
  const roleError = requireRole(user, ["admin"]);
  if (roleError) return errorResponse(roleError, user ? 403 : 401);
  const { id } = await params;
  try {
    return json(await cancelAdminOrder(id));
  } catch (error) {
    return orderActionFailure(error);
  }
}
