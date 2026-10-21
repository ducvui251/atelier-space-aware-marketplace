import type { Complaint } from "@atelier/contracts";
import { requestInternalService } from "@atelier/config/service-client";

/** Tell the reporter the outcome (note capped at the 1000 characters recommendation accepts). Best effort: a failure here must never fail the admin's Resolve, and recommendation dedupes repeats. */
export async function notifyReporter(complaint: Complaint, post: typeof requestInternalService = requestInternalService): Promise<void> {
  if (complaint.status === "open") return;
  try {
    await post("recommendation", "/v1/recommendation/notifications/complaint-resolved", {
      method: "POST",
      body: { reporterId: complaint.reporterId, complaintId: complaint.id, orderId: complaint.orderId, status: complaint.status, note: complaint.resolutionNote?.slice(0, 1000) || undefined },
    });
  } catch (error) {
    console.error("complaint notification failed", complaint.id, error);
  }
}
