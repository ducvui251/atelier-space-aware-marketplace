import type { NextRequest } from "next/server";
import { getHomeMusic, getPricingOverview, getSiteBanner, listMusicTracks } from "@/lib/gateway/clients/admin.client";
import { getAuthUser, requireRole } from "@/lib/server/auth";
import { json, errorResponse } from "@/lib/server/respond";
import { serviceErrorResponse } from "@/lib/server/service-error";

export async function GET(request: NextRequest) {
  const user = await getAuthUser(request);
  const roleError = requireRole(user, ["admin"]);
  if (roleError) return errorResponse(roleError, user ? 403 : 401);
  try {
    const [pricing, banner, home, library] = await Promise.all([getPricingOverview(), getSiteBanner(), getHomeMusic(), listMusicTracks()]);
    return json({ pricing, banner, music: { homeTrackId: home.trackId, tracks: library.items } });
  } catch (error) {
    return serviceErrorResponse(error);
  }
}
