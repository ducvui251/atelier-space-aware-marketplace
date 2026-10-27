import type { NextRequest } from "next/server";
import { signPrincipal } from "@atelier/config/principal";
import { requestService, ServiceClientError } from "@/lib/gateway/http-client";
import { getAuthUser } from "@/lib/server/auth";
import { errorResponse, json } from "@/lib/server/respond";

const TIMEOUT_MS = 8000;

/**
 * One call to the account service on behalf of the signed-in user (a signed principal, never a caller-supplied id).
 * The service's own 4xx answers (limit reached, unknown address) pass through; anything else is a clear 502.
 */
export async function callAddresses(request: NextRequest, path: string, init: { method?: string; body?: unknown; status?: number } = {}) {
  const user = await getAuthUser(request);
  if (!user) return errorResponse("Unauthorized", 401);
  try {
    const result = await requestService("account", path, {
      method: init.method ?? "GET",
      ...(init.body === undefined ? {} : { body: init.body }),
      headers: { "x-principal": signPrincipal(user.id), ...(request.headers.get("authorization") ? { authorization: request.headers.get("authorization")! } : {}) },
      timeoutMs: TIMEOUT_MS,
    });
    return json(result, init.status ?? 200);
  } catch (error) {
    if (error instanceof ServiceClientError && error.status >= 400 && error.status < 500) return errorResponse(error.message, error.status);
    return errorResponse("Couldn't reach your saved addresses right now. Please try again.", 502);
  }
}
