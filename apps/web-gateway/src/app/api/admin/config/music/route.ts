import type { NextRequest } from "next/server";
import { SiteMusicSchema } from "@atelier/contracts";
import { saveHomeMusic } from "@/lib/gateway/clients/admin.client";
import { getAuthUser, requireRole } from "@/lib/server/auth";
import { errorResponse, json } from "@/lib/server/respond";
import { serviceErrorResponse } from "@/lib/server/service-error";

export async function PUT(request: NextRequest) {
  const user = await getAuthUser(request);
  const roleError = requireRole(user, ["admin"]);
  if (roleError) return errorResponse(roleError, user ? 403 : 401);
  const parsed = SiteMusicSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return errorResponse("trackId must be a track id or null", 400);
  try {
    return json(await saveHomeMusic(parsed.data.trackId));
  } catch (error) {
    return serviceErrorResponse(error);
  }
}
