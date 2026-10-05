import type { NextRequest } from "next/server";
import { savePricing } from "@/lib/gateway/clients/admin.client";
import { getAuthUser, requireRole } from "@/lib/server/auth";
import { json, errorResponse } from "@/lib/server/respond";
import { serviceErrorResponse } from "@/lib/server/service-error";

export async function PUT(request: NextRequest) {
  const user = await getAuthUser(request);
  const roleError = requireRole(user, ["admin"]);
  if (roleError || !user) return errorResponse(roleError ?? "Unauthorized", user ? 403 : 401);
  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object") return errorResponse("A JSON body is required", 400);
  try {
    return json(await savePricing(body as Record<string, unknown>, user.email));
  } catch (error) {
    return serviceErrorResponse(error);
  }
}
