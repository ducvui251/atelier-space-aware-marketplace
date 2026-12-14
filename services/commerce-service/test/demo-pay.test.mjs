import assert from "node:assert/strict";
import test from "node:test";
import { cancelDemoPayment, confirmDemoPayment, demoPayment } from "../src/application/demo-pay.ts";

const code = "ATL12AB34CD";
function fixture(status = "open") {
  const calls = { confirm: [], released: [] };
  const seen = new Set();
  return { calls, deps: {
    tx: (fn) => fn(undefined),
    recordEvent: async (id) => { if (seen.has(id)) return false; seen.add(id); return true; },
    getSession: async (key) => (key === `bank_${code}` ? { status, orderIds: ["o1"], amountVnd: 250000 } : null),
    totalVnd: async () => 250000,
    confirm: async (key) => { calls.confirm.push(key); return true; },
    fail: async () => ({ reservationIds: ["r1"] }), release: async (ids) => { calls.released.push(...ids); }, syncInventory: async () => {}, log: () => {},
  } };
}

test("the demo page reads the session's amount and confirming pays it once", async () => {
  const { deps, calls } = fixture();
  assert.deepEqual(await demoPayment(code, deps), { code, amountVnd: 250000, status: "open" });
  assert.equal((await confirmDemoPayment(code, deps)).body.matched, true);
  await confirmDemoPayment(code, deps);
  assert.deepEqual(calls.confirm, [`bank_${code}`]);
});

test("cancelling releases an open payment and leaves a paid one alone", async () => {
  const open = fixture();
  assert.equal((await cancelDemoPayment(code, open.deps)).body.cancelled, true);
  assert.deepEqual(open.calls.released, ["r1"]);
  const paid = fixture("completed");
  assert.equal((await cancelDemoPayment(code, paid.deps)).body.cancelled, false);
  assert.deepEqual(paid.calls.released, []);
  assert.equal((await cancelDemoPayment("ATL00000000", open.deps)).status, 400);
});

test("an unknown code, a malformed one or an expired session pays nothing", async () => {
  const { deps, calls } = fixture("expired");
  assert.equal((await confirmDemoPayment("ATL00000000", deps)).status, 400);
  assert.equal(await demoPayment("../x", deps), null);
  assert.equal((await confirmDemoPayment(code, deps)).body.matched, false);
  assert.deepEqual(calls.confirm, []);
});
