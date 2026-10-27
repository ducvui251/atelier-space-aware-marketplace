import assert from "node:assert/strict";
import test from "node:test";
import { sweepAbandonedCheckouts } from "../src/application/abandoned-checkouts.ts";

function deps(overrides = {}) {
  const calls = { expire: [], release: [], logs: [], closed: [], confirmed: [] };
  return {
    calls,
    deps: {
      findStale: async () => [],
      stripeStatus: async () => "unpaid",
      closeAtStripe: async (id) => { calls.closed.push(id); return "closed"; },
      confirmPaid: async (id) => { calls.confirmed.push(id); },
      expire: async (orderIds) => { calls.expire.push(orderIds); return { reservationIds: [`r-${orderIds[0]}`] }; },
      release: async (ids) => { calls.release.push(ids); },
      log: (level, message) => calls.logs.push([level, message]),
      ...overrides,
    },
  };
}

const sessions = [
  { stripeSessionId: "s1", orderIds: ["o1"] },
  { stripeSessionId: "s2", orderIds: ["o2"] },
  { stripeSessionId: "s3", orderIds: ["o3"] },
];

test("expires an unpaid stale session and releases its reservations", async () => {
  const { deps: d, calls } = deps({ findStale: async () => [sessions[0]] });
  assert.deepEqual(await sweepAbandonedCheckouts(d, 35, "c"), { expired: 1, skipped: 0, confirmed: 0 });
  assert.deepEqual(calls.expire, [["o1"]]);
  assert.deepEqual(calls.release, [["r-o1"]]);
});

test("a session Stripe reports as paid is confirmed (never cancelled): the buyer's order becomes paid", async () => {
  const { deps: d, calls } = deps({ findStale: async () => [sessions[0], sessions[1]], stripeStatus: async () => "paid" });
  assert.deepEqual(await sweepAbandonedCheckouts(d, 13, "c"), { expired: 0, skipped: 0, confirmed: 2 });
  assert.deepEqual(calls.expire, []);
  assert.deepEqual(calls.confirmed, ["s1", "s2"]);
});

test("if confirming a paid session fails it is left alone and reported, never cancelled", async () => {
  const { deps: d, calls } = deps({ findStale: async () => [sessions[0]], stripeStatus: async () => "paid", confirmPaid: async () => { throw new Error("db down"); } });
  assert.deepEqual(await sweepAbandonedCheckouts(d, 13, "c"), { expired: 0, skipped: 1, confirmed: 0 });
  assert.deepEqual(calls.expire, []);
  assert.deepEqual(calls.logs.map(([level]) => level), ["error", "warn"]); // the failure, then the summary of what is stuck
});

test("never expires a session Stripe cannot be asked about", async () => {
  const { deps: d, calls } = deps({ findStale: async () => [sessions[0]], stripeStatus: async () => "unknown" });
  assert.deepEqual(await sweepAbandonedCheckouts(d, 35, "c"), { expired: 0, skipped: 1, confirmed: 0 });
  assert.deepEqual(calls.expire, []);
});

test("one failing session does not stop the rest", async () => {
  const { deps: d, calls } = deps({
    findStale: async () => sessions,
    expire: async (orderIds) => {
      if (orderIds[0] === "o2") throw new Error("boom");
      calls.expire.push(orderIds);
      return { reservationIds: [] };
    },
  });
  assert.deepEqual(await sweepAbandonedCheckouts(d, 35, "c"), { expired: 2, skipped: 1, confirmed: 0 });
  assert.deepEqual(calls.expire, [["o1"], ["o3"]]);
  assert.deepEqual(calls.logs.map(([level]) => level), ["error"]);
});

test("asks for sessions older than the given number of minutes", async () => {
  let asked;
  const { deps: d } = deps({ findStale: async (minutes) => { asked = minutes; return []; } });
  await sweepAbandonedCheckouts(d, 35, "c");
  assert.equal(asked, 35);
});

test("closes the session at Stripe before cancelling the orders, so the buyer cannot pay it any more", async () => {
  const order = [];
  const { deps: d } = deps({
    findStale: async () => [sessions[0]],
    closeAtStripe: async (id) => { order.push(`close ${id}`); return "closed"; },
    expire: async (orderIds) => { order.push(`expire ${orderIds[0]}`); return { reservationIds: [] }; },
  });
  await sweepAbandonedCheckouts(d, 15, "c");
  assert.deepEqual(order, ["close s1", "expire o1"]);
});

test("a buyer who paid in the last moment keeps the order: Stripe refuses to close a completed session, so it is confirmed", async () => {
  const { deps: d, calls } = deps({ findStale: async () => [sessions[0]], closeAtStripe: async () => "paid" });
  assert.deepEqual(await sweepAbandonedCheckouts(d, 13, "c"), { expired: 0, skipped: 0, confirmed: 1 });
  assert.deepEqual(calls.expire, []);
  assert.deepEqual(calls.confirmed, ["s1"]);
});

test("when Stripe cannot be asked to close the session the orders stay (never cancel what might still be paid)", async () => {
  const { deps: d, calls } = deps({ findStale: async () => [sessions[0]], closeAtStripe: async () => "unknown" });
  assert.deepEqual(await sweepAbandonedCheckouts(d, 13, "c"), { expired: 0, skipped: 1, confirmed: 0 });
  assert.deepEqual(calls.expire, []);
});
