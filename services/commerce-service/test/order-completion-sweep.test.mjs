import assert from "node:assert/strict";
import test from "node:test";
import { sweepShippedOrders } from "../src/application/order-completion.ts";

const NOW = new Date("2026-11-15T12:00:00Z");

test("the sweep asks to complete everything shipped before the window and reports how many it did", async () => {
  const calls = [];
  const result = await sweepShippedOrders({ complete: async (cutoff, correlationId) => { calls.push({ cutoff, correlationId }); return ["o1", "o2"]; } }, 48, NOW, "trace-1");
  assert.deepEqual(result, { completed: 2 });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].cutoff.toISOString(), "2026-11-13T12:00:00.000Z");
  assert.equal(calls[0].correlationId, "trace-1");
});

test("a shorter window moves the cutoff with it", async () => {
  let cutoff;
  await sweepShippedOrders({ complete: async (c) => { cutoff = c; return []; } }, 0.5, NOW, "trace-2");
  assert.equal(cutoff.toISOString(), "2026-11-15T11:30:00.000Z");
});

test("nothing to complete is zero, not an error", async () => {
  assert.deepEqual(await sweepShippedOrders({ complete: async () => [] }, 48, NOW, "trace-3"), { completed: 0 });
});
