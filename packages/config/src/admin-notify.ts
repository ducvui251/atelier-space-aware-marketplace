import type { AdminNotificationCreate } from "@atelier/contracts";
import { requestInternalService } from "./service-client.ts";

/**
 * Puts a line in the admin's notification bell. Best effort by design: whatever happened (a signup, a report) already
 * succeeded, so a failure here is only logged and never reaches the caller.
 */
export async function notifyAdmin(input: AdminNotificationCreate, request: typeof requestInternalService = requestInternalService): Promise<void> {
  try {
    await request("admin", "/v1/admin/notifications", { method: "POST", body: input });
  } catch (error) {
    console.error("admin notification failed", input.type, error instanceof Error ? error.message : error);
  }
}
