import type { Complaint } from "@atelier/contracts";
import type { ReturnRequestedPayload } from "@atelier/contracts/events";
import type { PoolClient } from "@atelier/persistence";
import { InternalServiceError, requestInternalService } from "@atelier/config/service-client";
import { createComplaint } from "./admin-repository.ts";

/** A buyer asked to return an order (Commerce's ReturnRequested event): it becomes a complaint of kind "return" for an admin to decide. */
export async function openReturnComplaint(
  payload: Pick<ReturnRequestedPayload, "orderId" | "buyerId" | "reason">,
  client: PoolClient,
  create: typeof createComplaint = createComplaint,
): Promise<void> {
  await create({ authUserId: payload.buyerId, orderId: payload.orderId, reason: payload.reason, kind: "return" }, client);
}

/**
 * Tells Commerce what the admin decided before a "return" complaint is resolved (approved = resolved, rejected = rejected).
 *  - "ok": go ahead and resolve (Commerce was told or already held this very decision, or this is not a return for Commerce);
 *  - "unavailable": Commerce could not be told, so the complaint stays open and the admin can try again;
 *  - "decided": the complaint or the order already holds a different answer (or no return is waiting), so resolving it now
 *    would make the complaint disagree with the order.
 */
export async function decideReturn(
  complaint: Pick<Complaint, "kind" | "orderId" | "status"> | null | undefined,
  status: "resolved" | "rejected",
  correlationId: string,
  post: typeof requestInternalService = requestInternalService,
): Promise<"ok" | "unavailable" | "decided"> {
  if (complaint?.kind === "return" && complaint.status !== "open") return "decided";
  if (!complaint || complaint.kind !== "return" || !complaint.orderId) return "ok";
  try {
    await post("commerce", `/v1/commerce/orders/${encodeURIComponent(complaint.orderId)}/return-decision`, { method: "POST", body: { approved: status === "resolved" }, correlationId });
    return "ok";
  } catch (error) {
    return error instanceof InternalServiceError && error.status === 409 ? "decided" : "unavailable";
  }
}
