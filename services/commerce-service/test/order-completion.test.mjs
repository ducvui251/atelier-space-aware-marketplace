import assert from "node:assert/strict";
import test from "node:test";
import { autoCompleteCutoff, autoCompletesAt, parseAutoCompleteHours, returnRefusal } from "../src/domain/order-completion.ts";

const NOW = new Date("2026-11-15T12:00:00Z");
const hoursAgo = (h) => new Date(NOW.getTime() - h * 3_600_000);
const facts = (extra = {}) => ({ status: "shipped", completedAt: null, returnStatus: null, ...extra });

test("the auto-complete window is 48 hours unless the setting is a number above zero", () => {
  for (const raw of [undefined, "", "abc", "0", "-3", "NaN", "Infinity"]) assert.equal(parseAutoCompleteHours(raw), 48, String(raw));
  assert.equal(parseAutoCompleteHours("24"), 24);
  assert.equal(parseAutoCompleteHours("0.5"), 0.5);
});

test("the cutoff is the window before now", () => {
  assert.equal(autoCompleteCutoff(NOW, 48).toISOString(), "2026-11-13T12:00:00.000Z");
  assert.equal(autoCompleteCutoff(NOW, 0.5).toISOString(), "2026-11-15T11:30:00.000Z");
});

test("a shipped order may be returned", () => {
  assert.equal(returnRefusal(facts(), NOW), null);
});

test("an order that has not shipped, or was cancelled, cannot be returned yet", () => {
  for (const status of ["pending", "confirmed", "paid", "cancelled"]) assert.equal(returnRefusal(facts({ status }), NOW), "NOT_YET_SHIPPED", status);
});

test("a completed order may be returned for 7 days, not after", () => {
  assert.equal(returnRefusal(facts({ status: "completed", completedAt: hoursAgo(6 * 24 + 23) }), NOW), null);
  assert.equal(returnRefusal(facts({ status: "completed", completedAt: hoursAgo(7 * 24 + 1) }), NOW), "WINDOW_CLOSED");
  assert.equal(returnRefusal(facts({ status: "completed", completedAt: null }), NOW), "WINDOW_CLOSED");
});

test("one request per order: any earlier answer refuses a second, whatever the status or the window", () => {
  for (const returnStatus of ["requested", "approved", "rejected"]) {
    assert.equal(returnRefusal(facts({ returnStatus }), NOW), "ALREADY_REQUESTED", returnStatus);
    assert.equal(returnRefusal(facts({ status: "completed", completedAt: hoursAgo(1000), returnStatus }), NOW), "ALREADY_REQUESTED", returnStatus);
  }
});

test("the window can be changed by the caller", () => {
  assert.equal(returnRefusal(facts({ status: "completed", completedAt: hoursAgo(3 * 24) }), NOW, 2), "WINDOW_CLOSED");
  assert.equal(returnRefusal(facts({ status: "completed", completedAt: hoursAgo(3 * 24) }), NOW, 3.5), null);
});

const SHIPPED = new Date("2026-11-10T12:00:00Z");
test("a shipped order completes by itself the window after it shipped; the server's own window decides", () => {
  assert.equal(autoCompletesAt({ status: "shipped", shippedAt: SHIPPED, returnStatus: null }, 48)?.toISOString(), "2026-11-12T12:00:00.000Z");
  assert.equal(autoCompletesAt({ status: "shipped", shippedAt: SHIPPED, returnStatus: null }, 24)?.toISOString(), "2026-11-11T12:00:00.000Z");
});

test("nothing is promised for an order that is not shipped, has no shipping time, or has a return waiting or approved; a declined return lets the clock run", () => {
  const ok = { status: "shipped", shippedAt: SHIPPED, returnStatus: null };
  for (const status of ["pending", "paid", "completed", "cancelled"]) assert.equal(autoCompletesAt({ ...ok, status }, 48), null, status);
  assert.equal(autoCompletesAt({ ...ok, shippedAt: null }, 48), null);
  for (const returnStatus of ["requested", "approved"]) assert.equal(autoCompletesAt({ ...ok, returnStatus }, 48), null, returnStatus);
  assert.equal(autoCompletesAt({ ...ok, returnStatus: "rejected" }, 48)?.toISOString(), "2026-11-12T12:00:00.000Z");
});
