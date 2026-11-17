import type { ComplaintKind } from "@atelier/contracts";

/** The wording of the admin's two resolve buttons for each kind of complaint, and a reminder where one needs it. */
export function complaintCopy(kind: ComplaintKind | undefined): { approve: string; reject: string; hint?: string } {
  if (kind === "return") {
    return { approve: "Approve return", reject: "Reject", hint: "After approving, refund the payment in Stripe. The order then shows as Refunded." };
  }
  // An artist's dispute of an AI label: upholding it clears the work as human-made, rejecting it keeps the AI label.
  if (kind === "ai_flag_dispute") return { approve: "Clear: made by hand", reject: "Keep AI label" };
  return { approve: "Mark resolved", reject: "Reject" };
}
