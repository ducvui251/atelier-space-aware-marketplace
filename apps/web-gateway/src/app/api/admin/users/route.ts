import type { NextRequest } from "next/server";
import { getAdminUsers } from "@/lib/gateway/clients/admin.client";
import { getAuthUser, requireRole } from "@/lib/server/auth";
import { json, errorResponse } from "@/lib/server/respond";

export async function GET(request: NextRequest) {
  const user = await getAuthUser(request);
  const roleError = requireRole(user, ["admin"]);
  if (roleError) return errorResponse(roleError, user ? 403 : 401);

  const params = request.nextUrl.searchParams;
  const role = params.get("role") === "artist" ? "artist" : "buyer"; // the UI says "customer" for buyer
  try {
    return json(
      await getAdminUsers({
        role,
        status: params.get("status") ?? undefined,
        q: params.get("q") ?? undefined,
        from: params.get("from") ?? undefined,
        to: params.get("to") ?? undefined,
        page: Number(params.get("page") ?? "1") || 1,
        limit: Number(params.get("limit") ?? "25") || 25,
      }),
    );
  } catch {
    return errorResponse("Couldn't load users", 400);
  }
}
