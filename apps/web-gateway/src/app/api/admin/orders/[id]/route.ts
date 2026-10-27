import type { NextRequest } from "next/server";
import { OrderAddressUpdateRequestSchema } from "@atelier/contracts";
import { deleteAdminOrder, updateAdminOrderAddress } from "@/lib/gateway/clients/admin.client";
import { getAuthUser, requireRole } from "@/lib/server/auth";
import { json, errorResponse } from "@/lib/server/respond";
import { orderActionFailure } from "@/lib/server/order-action-failure";

/** Permanently deletes an unpaid order whose payment window is over. */
export async function DELETE(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const user = await getAuthUser(request);
  const roleError = requireRole(user, ["admin"]);
  if (roleError) return errorResponse(roleError, user ? 403 : 401);
  const { id } = await params;
  try {
    return json(await deleteAdminOrder(id));
  } catch (error) {
    return orderActionFailure(error);
  }
}

/** Corrects the shipping address of an order that has not shipped yet. */
export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const user = await getAuthUser(request);
  const roleError = requireRole(user, ["admin"]);
  if (roleError) return errorResponse(roleError, user ? 403 : 401);
  const parsed = OrderAddressUpdateRequestSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return errorResponse(parsed.error.issues[0]?.message ?? "A complete shipping address is required", 400);
  const { id } = await params;
  try {
    return json(await updateAdminOrderAddress(id, parsed.data));
  } catch (error) {
    return orderActionFailure(error);
  }
}
