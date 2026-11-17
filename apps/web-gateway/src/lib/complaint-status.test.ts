import { expect, it } from "vitest";
import { complaintByOrder } from "./complaint-status";

const c = (id: string, orderId: string | null | undefined, status: "open" | "resolved" | "rejected", resolutionNote?: string, kind?: "report" | "ai_flag_dispute" | "return") => ({ id, orderId, status, resolutionNote, kind });

it("keeps the latest complaint per order (items arrive newest first)", () => {
  const map = complaintByOrder([c("c3", "o1", "resolved", "Refunded"), c("c2", "o2", "open"), c("c1", "o1", "open")]);
  expect(map.get("o1")).toEqual({ status: "resolved", note: "Refunded" });
  expect(map.get("o2")).toEqual({ status: "open", note: undefined });
});

it("leaves out orders without complaints and complaints without an order", () => {
  const map = complaintByOrder([c("c1", undefined, "open"), c("c2", null, "rejected")]);
  expect(map.size).toBe(0);
  expect(map.has("o9")).toBe(false);
});

it("a return request is not a report: it neither marks the order Reported nor hides an earlier report", () => {
  const map = complaintByOrder([c("c2", "o1", "open", undefined, "return"), c("c1", "o1", "resolved", "Sorted", "report")]);
  expect(map.get("o1")).toEqual({ status: "resolved", note: "Sorted" });
  expect(complaintByOrder([c("c3", "o2", "open", undefined, "return")]).size).toBe(0);
});
