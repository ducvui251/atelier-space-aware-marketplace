import assert from "node:assert/strict";
import test from "node:test";
import { planPayment } from "../src/application/checkout-provider.ts";
import { sweepAbandonedCheckouts } from "../src/application/abandoned-checkouts.ts";

test("planPayment maps each method to its provider and session prefix", () => {
  assert.deepEqual(planPayment("card"), { provider: "stripe", prefix: "cs_" });
  assert.deepEqual(planPayment("wallet"), { provider: "stripe", prefix: "cs_" });
  assert.deepEqual(planPayment("momo"), { provider: "momo", prefix: "momo_" });
  assert.deepEqual(planPayment("bank_transfer"), { provider: "sepay", prefix: "bank_" });
  assert.deepEqual(planPayment("cod"), { provider: "cod", prefix: "cod_" });
});

test("sweeper expires a stale MoMo session without ever asking Stripe", async () => {
  const stripeCalls = [];
  const isStripe = (id) => id.startsWith("cs_");
  const deps = {
    findStale: async () => [{ stripeSessionId: "momo_o1", orderIds: ["o1"] }],
    stripeStatus: async (id) => { if (isStripe(id)) stripeCalls.push(id); return isStripe(id) ? "unpaid" : "unpaid"; },
    closeAtStripe: async (id) => { if (isStripe(id)) stripeCalls.push(id); return "closed"; },
    confirmPaid: async () => {},
    expire: async () => ({ reservationIds: ["r1"] }),
    release: async () => {},
    log: () => {},
  };
  assert.deepEqual(await sweepAbandonedCheckouts(deps, 13, "c"), { expired: 1, skipped: 0, confirmed: 0 });
  assert.deepEqual(stripeCalls, []);
});
