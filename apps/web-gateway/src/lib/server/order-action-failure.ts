import { ServiceClientError } from "@/lib/gateway/http-client";
import { errorResponse } from "@/lib/server/respond";

/** The commerce rules decide (paid, still payable, shipped): their message and 404/409 reach the admin as they are. */
export function orderActionFailure(error: unknown) {
  if (error instanceof ServiceClientError && (error.status === 404 || error.status === 409)) return errorResponse(error.message, error.status);
  return errorResponse("Couldn't update the order right now. Please try again.", 502);
}
