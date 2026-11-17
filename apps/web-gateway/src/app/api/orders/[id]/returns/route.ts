import type { NextRequest } from "next/server";
import { requestReturn } from "@/lib/gateway/clients/orders.client";
import { ServiceClientError } from "@/lib/gateway/http-client";
import { getAuthUser } from "@/lib/server/auth";
import { json, errorResponse } from "@/lib/server/respond";

/** A buyer asks to return an order they own: while it is shipped, and for 7 days after it completed. An admin decides in the complaints queue. */
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const user = await getAuthUser(request);
  if (!user) return errorResponse("Unauthorized", 401);
  if (user.role !== "buyer") return errorResponse("Forbidden: requires buyer role", 403);
  const { id } = await params;
  const body = await request.json().catch(() => null);
  const reason = typeof body?.reason === "string" ? body.reason.trim() : "";
  if (!reason) return errorResponse("reason is required", 400);
  try {
    return json(await requestReturn(id, user.id, reason, user));
  } catch (error) {
    // Commerce's own words for a refusal (not found, window closed, already requested); anything else is an outage.
    if (error instanceof ServiceClientError && (error.status === 404 || error.status === 409)) return errorResponse(error.message, error.status);
    return errorResponse("The return request could not be sent right now. Please try again.", 502);
  }
}
