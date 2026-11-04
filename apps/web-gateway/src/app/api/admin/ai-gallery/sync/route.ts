import type { NextRequest } from "next/server";
import { AiGallerySyncRequestSchema } from "@atelier/contracts";
import { syncAiGalleries } from "@/lib/gateway/clients/exhibition.client";
import { getAuthUser, requireRole } from "@/lib/server/auth";
import { errorResponse, json } from "@/lib/server/respond";
import { serviceErrorResponse } from "@/lib/server/service-error";

/** "Hang AI works now" from the admin Config page; the same sync the label events and the periodic reconcile run. */
export async function POST(request: NextRequest) {
  const user = await getAuthUser(request);
  const roleError = requireRole(user, ["admin"]);
  if (roleError) return errorResponse(roleError, user ? 403 : 401);
  const parsed = AiGallerySyncRequestSchema.safeParse(await request.json().catch(() => ({})));
  if (!parsed.success) return errorResponse("Invalid request", 400);
  try { return json(await syncAiGalleries(parsed.data)); }
  catch (error) { return serviceErrorResponse(error); }
}
