import type { NextRequest } from "next/server";
import { AddressInputSchema } from "@atelier/contracts";
import { callAddresses } from "@/lib/server/address-proxy";
import { getAuthUser } from "@/lib/server/auth";
import { errorResponse } from "@/lib/server/respond";

export async function GET(request: NextRequest) {
  return callAddresses(request, "/v1/account/me/addresses");
}

export async function POST(request: NextRequest) {
  if (!(await getAuthUser(request))) return errorResponse("Unauthorized", 401);
  const parsed = AddressInputSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return errorResponse(parsed.error.issues[0]?.message ?? "A complete address is required", 400);
  return callAddresses(request, "/v1/account/me/addresses", { method: "POST", body: parsed.data, status: 201 });
}
