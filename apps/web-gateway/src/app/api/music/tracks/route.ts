import type { NextRequest } from "next/server";
import { listMusicTracks } from "@/lib/gateway/clients/admin.client";
import { getAuthUser, requireRole } from "@/lib/server/auth";
import { errorResponse, json } from "@/lib/server/respond";
import { serviceErrorResponse } from "@/lib/server/service-error";

/** The library, for the people who may choose a track: admins and artists (artists cannot add or remove any). */
export async function GET(request: NextRequest) {
  const user = await getAuthUser(request);
  const roleError = requireRole(user, ["admin", "artist"]);
  if (roleError) return errorResponse(roleError, user ? 403 : 401);
  try {
    return json(await listMusicTracks());
  } catch (error) {
    return serviceErrorResponse(error);
  }
}
