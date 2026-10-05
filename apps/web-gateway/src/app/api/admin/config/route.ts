import type { NextRequest } from "next/server";
import { getPricingOverview, getSiteBanner } from "@/lib/gateway/clients/admin.client";
import { getAuthUser, requireRole } from "@/lib/server/auth";
import { json, errorResponse } from "@/lib/server/respond";
import { serviceErrorResponse } from "@/lib/server/service-error";

export async function GET(request: NextRequest) {
  const user = await getAuthUser(request);
  const roleError = requireRole(user, ["admin"]);
  if (roleError) return errorResponse(roleError, user ? 403 : 401);
  try {
    const [pricing, banner] = await Promise.all([getPricingOverview(), getSiteBanner()]);
    return json({ pricing, banner });
  } catch (error) {
    return serviceErrorResponse(error);
  }
}
