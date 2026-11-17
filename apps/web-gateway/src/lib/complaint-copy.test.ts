import { expect, it } from "vitest";
import { complaintCopy } from "./complaint-copy";

it("a return request is approved or rejected, with a reminder that the refund is made in Stripe", () => {
  expect(complaintCopy("return")).toEqual({
    approve: "Approve return",
    reject: "Reject",
    hint: "After approving, refund the payment in Stripe. The order then shows as Refunded.",
  });
});

it("an AI label dispute keeps its own wording", () => {
  expect(complaintCopy("ai_flag_dispute")).toEqual({ approve: "Clear: made by hand", reject: "Keep AI label" });
});

it("an ordinary report is marked resolved or rejected", () => {
  for (const kind of [undefined, "report" as const]) expect(complaintCopy(kind)).toEqual({ approve: "Mark resolved", reject: "Reject" });
});
