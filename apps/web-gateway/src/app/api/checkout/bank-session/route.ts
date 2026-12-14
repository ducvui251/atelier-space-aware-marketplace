import type { NextRequest } from "next/server";
import { getAuthUser } from "@/lib/server/auth";
import { json, errorResponse } from "@/lib/server/respond";
import { ServiceClientError } from "@/lib/gateway/http-client";
import { getBankSession } from "@/lib/gateway/clients/commerce-checkout.client";

/** What the bank-transfer page shows, read from the stored session (never from the page URL) and only for its own buyer. */
export async function GET(request: NextRequest) {
  const user = await getAuthUser(request);
  if (!user) return errorResponse("Unauthorized", 401);
  if (user.role !== "buyer") return errorResponse("Forbidden: requires buyer role", 403);
  const sessionId = request.nextUrl.searchParams.get("session_id") ?? "";
  if (!sessionId) return errorResponse("session_id is required", 400);
  try {
    return json(await getBankSession(sessionId, user));
  } catch (error) {
    if (error instanceof ServiceClientError && [401, 403, 404].includes(error.status)) return errorResponse(error.message, error.status);
    return errorResponse("Could not load the bank transfer details", 503);
  }
}
