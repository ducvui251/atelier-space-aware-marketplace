import type { NextRequest } from "next/server";
import { getComplaintsByReporter } from "@/lib/gateway/clients/admin.client";
import { getAuthUser } from "@/lib/server/auth";
import { json, errorResponse } from "@/lib/server/respond";

/** The signed-in user's own complaints. A reporterId in the URL is ignored on purpose. */
export async function GET(request: NextRequest) {
  const user = await getAuthUser(request);
  if (!user) return errorResponse("Unauthorized", 401);
  try { return json(await getComplaintsByReporter(user.id)); }
  catch { return errorResponse("Reports are unavailable", 503); }
}
