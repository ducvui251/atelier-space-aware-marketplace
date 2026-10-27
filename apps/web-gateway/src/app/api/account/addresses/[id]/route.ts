import type { NextRequest } from "next/server";
import { AddressUpdateSchema } from "@atelier/contracts";
import { callAddresses } from "@/lib/server/address-proxy";
import { getAuthUser } from "@/lib/server/auth";
import { errorResponse } from "@/lib/server/respond";

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  if (!(await getAuthUser(request))) return errorResponse("Unauthorized", 401);
  const parsed = AddressUpdateSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return errorResponse(parsed.error.issues[0]?.message ?? "Nothing valid to change", 400);
  const { id } = await params;
  return callAddresses(request, `/v1/account/me/addresses/${encodeURIComponent(id)}`, { method: "PATCH", body: parsed.data });
}

export async function DELETE(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return callAddresses(request, `/v1/account/me/addresses/${encodeURIComponent(id)}`, { method: "DELETE" });
}
