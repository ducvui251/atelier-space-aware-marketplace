import type { NextRequest } from "next/server";
import { saveSiteBanner } from "@/lib/gateway/clients/admin.client";
import { getAuthUser, requireRole } from "@/lib/server/auth";
import { json, errorResponse } from "@/lib/server/respond";
import { serviceErrorResponse } from "@/lib/server/service-error";

export async function PUT(request: NextRequest) {
  const user = await getAuthUser(request);
  const roleError = requireRole(user, ["admin"]);
  if (roleError) return errorResponse(roleError, user ? 403 : 401);
  const body = await request.json().catch(() => null);
  if (!body || typeof body.text !== "string" || typeof body.enabled !== "boolean") return errorResponse("text and enabled are required", 400);
  try {
    return json(await saveSiteBanner({ text: body.text, enabled: body.enabled }));
  } catch (error) {
    return serviceErrorResponse(error);
  }
}
