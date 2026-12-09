import type { NextRequest } from "next/server";
import { createComplaint } from "@/lib/gateway/clients/admin.client";
import { listOrders } from "@/lib/gateway/clients/orders.client";
import { getAuthUser } from "@/lib/server/auth";
import { json, errorResponse } from "@/lib/server/respond";

/** A buyer reports one of their own orders; someone else's order answers like a missing one. */
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const user = await getAuthUser(request);
  if (!user) return errorResponse("Unauthorized", 401);
  const { id } = await params;
  const body = await request.json().catch(() => null);
  const reason = typeof body?.reason === "string" ? body.reason.trim() : "";
  if (!reason) return errorResponse("reason is required", 400);
  try {
    const { items } = await listOrders(user.id);
    if (!items.some((order) => order.id === id)) return errorResponse("Order not found", 404);
    return json(await createComplaint({ reporterId: user.id, orderId: id, reason, evidenceUrl: typeof body.evidenceUrl === "string" ? body.evidenceUrl : undefined }), 201);
  } catch { return errorResponse("Complaint could not be created", 409); }
}
