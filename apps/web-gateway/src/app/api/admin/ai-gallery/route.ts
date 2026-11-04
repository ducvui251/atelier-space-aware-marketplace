import type { NextRequest } from "next/server";
import { AiGallerySettingsRequestSchema } from "@atelier/contracts";
import { getAiGalleryConfig, saveAiGalleryConfig } from "@/lib/gateway/clients/exhibition.client";
import { getAuthUser, requireRole } from "@/lib/server/auth";
import { errorResponse, json } from "@/lib/server/respond";
import { serviceErrorResponse } from "@/lib/server/service-error";

/** The admin's switches for the automatically filled AI galleries. */
export async function GET(request: NextRequest) {
  const user = await getAuthUser(request);
  const roleError = requireRole(user, ["admin"]);
  if (roleError) return errorResponse(roleError, user ? 403 : 401);
  try { return json(await getAiGalleryConfig()); }
  catch (error) { return serviceErrorResponse(error); }
}

export async function PATCH(request: NextRequest) {
  const user = await getAuthUser(request);
  const roleError = requireRole(user, ["admin"]);
  if (roleError) return errorResponse(roleError, user ? 403 : 401);
  const parsed = AiGallerySettingsRequestSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return errorResponse(parsed.error.issues[0]?.message ?? "Invalid AI gallery settings", 400);
  try { return json(await saveAiGalleryConfig(parsed.data)); }
  catch (error) { return serviceErrorResponse(error); }
}
