import type { NextRequest } from "next/server";
import { confirmReceived } from "@/lib/gateway/clients/orders.client";
import { getAuthUser } from "@/lib/server/auth";
import { json, errorResponse } from "@/lib/server/respond";

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const user = await getAuthUser(request);
  if (!user) return errorResponse("Unauthorized", 401);
  if (user.role !== "buyer") return errorResponse("Forbidden: requires buyer role", 403);
  const { id } = await params;
  try { return json(await confirmReceived(id, user.id, user)); }
  catch { return errorResponse("Order cannot be confirmed", 409); }
}
