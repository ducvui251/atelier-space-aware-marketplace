import assert from "node:assert/strict";
import test from "node:test";
import { notifyReporter } from "../src/infrastructure/complaint-notify.ts";

const complaint = { id: "c1", reporterId: "r1", orderId: "o1", reason: "Cracked frame", status: "resolved", resolutionNote: "Replacement sent" };

test("notifyReporter posts the outcome to recommendation once", async () => {
  const calls = [];
  await notifyReporter(complaint, async (...args) => { calls.push(args); return { notified: true }; });
  assert.equal(calls.length, 1);
  assert.equal(calls[0][0], "recommendation");
  assert.equal(calls[0][1], "/v1/recommendation/notifications/complaint-resolved");
  assert.equal(calls[0][2].method, "POST");
  assert.deepEqual(calls[0][2].body, { reporterId: "r1", complaintId: "c1", orderId: "o1", status: "resolved", note: "Replacement sent" });
});

test("a failing notification never throws", async (t) => {
  t.mock.method(console, "error", () => {});
  await notifyReporter(complaint, async () => { throw new Error("recommendation is down"); });
});

test("an open complaint is not announced", async () => {
  let called = false;
  await notifyReporter({ ...complaint, status: "open" }, async () => { called = true; return {}; });
  assert.equal(called, false);
});

test("a note over 1000 characters is cut so recommendation does not answer 400", async () => {
  const calls = [];
  await notifyReporter({ ...complaint, resolutionNote: "x".repeat(1001) }, async (...args) => { calls.push(args); return {}; });
  assert.equal(calls[0][2].body.note.length, 1000);
  await notifyReporter({ ...complaint, resolutionNote: undefined }, async (...args) => { calls.push(args); return {}; });
  assert.equal(calls[1][2].body.note, undefined);
});
