import assert from "node:assert/strict";
import test from "node:test";
import { randomUUID } from "node:crypto";
import { getPool, query } from "@atelier/persistence";
import { applyReturnDecision, autoCompleteShippedOrders, confirmReceived, requestReturn } from "../src/infrastructure/order-actions-repository.ts";

// Runs in the CI integration job (docker-compose.test.yml provides COMMERCE_TEST_DATABASE_URL); skipped everywhere else.
test("shipped orders complete by the buyer or by the sweep exactly once; a return pauses the sweep", { skip: !process.env.COMMERCE_TEST_DATABASE_URL }, async (t) => {
  process.env.DATABASE_URL = process.env.COMMERCE_TEST_DATABASE_URL;
  assert.equal(new URL(process.env.DATABASE_URL).pathname, "/atelier_test");
  t.after(() => getPool().end());
  const buyerId = randomUUID(), correlationId = randomUUID();
  const insert = async (status, shippedHoursAgo, returnStatus = null) => {
    const id = randomUUID();
    await query(
      `insert into commerce.orders (id, buyer_id, artwork_id, edition_type, total_amount, status, shipping_address, idempotency_key, shipped_at, return_status)
       values ($1, $2, $3, 'original', 10, $4, '{}', $5, now() - ($6 || ' hours')::interval, $7)`,
      [id, buyerId, randomUUID(), status, randomUUID(), String(shippedHoursAgo), returnStatus],
    );
    return id;
  };
  const completedEvents = async (id) => (await query("select payload from commerce.event_outbox where event_type = 'OrderCompleted' and aggregate_id = $1", [id])).length;

  const old = await insert("shipped", 49), recent = await insert("shipped", 10), paused = await insert("shipped", 49, "requested"), rejected = await insert("shipped", 49, "rejected");
  const swept = await autoCompleteShippedOrders(new Date(Date.now() - 48 * 3_600_000), correlationId);
  assert.deepEqual(swept.filter((id) => [old, recent, paused, rejected].includes(id)).sort(), [old, rejected].sort());
  assert.equal(await completedEvents(old), 1);
  assert.equal(await completedEvents(paused), 0);
  assert.deepEqual(await autoCompleteShippedOrders(new Date(Date.now() - 48 * 3_600_000), correlationId), swept.filter((id) => ![old, rejected].includes(id)), "a second sweep completes nothing new");

  const confirmed = await confirmReceived(recent, buyerId, correlationId);
  assert.equal(confirmed?.status, "completed");
  assert.equal((await confirmReceived(recent, buyerId, correlationId))?.status, "completed");
  assert.equal(await completedEvents(recent), 1, "two confirmations, one event");
  assert.equal(await confirmReceived(recent, randomUUID(), correlationId), null);

  assert.equal((await applyReturnDecision(paused, true))?.order?.returnStatus, "approved");
  assert.equal((await applyReturnDecision(paused, true))?.order?.returnStatus, "approved", "the same answer twice changes nothing");
  assert.deepEqual(await applyReturnDecision(paused, false), { refusal: "DECIDED_DIFFERENTLY" }, "decided once");
  assert.deepEqual(await applyReturnDecision(randomUUID(), true), { refusal: "NO_REQUEST" });
  assert.deepEqual(await requestReturn(paused, buyerId, "again", correlationId), { refusal: "ALREADY_REQUESTED" });
  assert.equal(await completedEvents(paused), 0, "an approved return never auto-completes");
});
