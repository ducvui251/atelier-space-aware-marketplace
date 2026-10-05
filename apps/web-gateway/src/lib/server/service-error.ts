import { errorResponse } from "@/lib/server/respond";
import { ServiceClientError } from "@/lib/gateway/http-client";

/** A 4xx from a service carries a user-facing validation message; anything else is a generic 503. */
export function serviceErrorResponse(error: unknown) {
  if (error instanceof ServiceClientError && error.status >= 400 && error.status < 500) return errorResponse(error.message, error.status);
  return errorResponse("Settings service unavailable", 503);
}
