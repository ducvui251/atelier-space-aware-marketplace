import assert from "node:assert/strict";
import test from "node:test";
import { randomUUID } from "node:crypto";
import { getPool, query, transaction } from "@atelier/persistence";
import { persistPendingCheckout, saveCheckoutSession, confirmCheckoutSession, recordPaymentEvent, handlePaymentFailed } from "../src/infrastructure/commerce-repository.ts";

test("checkout and webhook effects share their caller transaction; confirmation and failure races converge", async (t) => {
  process.env.DATABASE_URL = process.env.COMMERCE_TEST_DATABASE_URL;
  assert.equal(new URL(process.env.DATABASE_URL).pathname, "/atelier_test");
  t.after(() => getPool().end());
  const buyerId = randomUUID(), artworkId = randomUUID(), correlationId = randomUUID();
  const input = { buyerId, items: [{ artworkId, editionType: "original", totalAmount: 20, currency: "USD", title: "Fixture" }], shippingAddress: { fullName: "Fixture", address: "1 Test", city: "Test", postalCode: "12345", country: "US", phone: "123" }, method: "card", idempotencyKey: randomUUID() };
  await assert.rejects(transaction(async (client) => {
    await persistPendingCheckout(input, correlationId, client);
    throw new Error("Stripe unavailable");
  }), /Stripe unavailable/);
  assert.equal((await query("select count(*)::int as n from commerce.orders where buyer_id=$1", [buyerId]))[0].n, 0);
  const orders = await persistPendingCheckout(input, correlationId);
  const sessionId = `cs_${randomUUID()}`;
  await saveCheckoutSession({ stripeSessionId: sessionId, buyerId, orderIds: orders.map(o => o.id), reservationIds: [] });
  const eventId = `evt_${randomUUID()}`;
  await assert.rejects(transaction(async (client) => {
    assert.equal(await recordPaymentEvent(eventId, "checkout.session.completed", {}, client), true);
    await confirmCheckoutSession(sessionId, correlationId, client);
    throw new Error("Failure after payment update");
  }), /Failure after payment update/);
  assert.equal((await query("select count(*)::int as n from commerce.payment_events where provider_event_id=$1", [eventId]))[0].n, 0);
  assert.equal((await query("select status from commerce.orders where id=$1", [orders[0].id]))[0].status, "pending");
  const results = await Promise.all(Array.from({length: 10}, () => transaction(async client => {
    if (!await recordPaymentEvent(eventId, "checkout.session.completed", {}, client)) return false;
    await confirmCheckoutSession(sessionId, correlationId, client);
    return true;
  })));
  assert.equal(results.filter(Boolean).length, 1);
  assert.equal(await confirmCheckoutSession(sessionId, correlationId), null);
  assert.equal(await handlePaymentFailed(orders.map(o => o.id), correlationId), null);
  assert.equal((await query("select count(*)::int as n from commerce.event_outbox where event_type='PaymentSucceeded' and aggregate_id=$1", [orders[0].id]))[0].n, 1);
  const lateOrders = await persistPendingCheckout({...input, idempotencyKey: randomUUID()}, correlationId);
  const lateSession = `cs_${randomUUID()}`;
  await saveCheckoutSession({stripeSessionId:lateSession,buyerId,orderIds:lateOrders.map(o=>o.id),reservationIds:[]});
  await handlePaymentFailed(lateOrders.map(o=>o.id),correlationId);
  assert.ok(await confirmCheckoutSession(lateSession,correlationId));
  assert.equal((await query("select status from commerce.orders where id=$1",[lateOrders[0].id]))[0].status,"paid");
});
