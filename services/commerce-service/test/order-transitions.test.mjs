import assert from "node:assert/strict";
import test from "node:test";
import { getPool } from "@atelier/persistence";
import { applyReturnDecision, autoCompleteShippedOrders, confirmReceived, requestReturn, shipOrder } from "../src/infrastructure/order-actions-repository.ts";

const CORRELATION = "11111111-1111-4111-8111-111111111111";
const ORDER = { id: "o1", buyer_id: "b1", artwork_id: "a1", edition_type: "original", total_amount: "10", currency: "USD", status: "shipped", created_at: "2026-11-10T00:00:00Z", shipping_address: { fullName: "Buyer", address: "1 St", city: "Hanoi", phone: "090" }, shipped_at: "2026-11-11T00:00:00Z", completed_at: null, return_status: null };
const NOW = new Date("2026-11-15T12:00:00Z");
const daysAgo = (d) => new Date(NOW.getTime() - d * 86_400_000).toISOString();

/** Pool and transaction client share one script: the first handler whose pattern matches the SQL answers it. Everything is logged. */
function db(t, handlers) {
  process.env.DATABASE_URL = "postgres://unit:unit@localhost/unit";
  process.env.ARTIST_ARTWORK_SERVICE_URL = "http://artist-artwork.invalid";
  const log = [];
  const run = async (sql, params) => {
    log.push({ sql, params });
    const handler = handlers.find((h) => h.match.test(sql));
    return { rows: handler ? (typeof handler.rows === "function" ? handler.rows(params) : handler.rows) : [] };
  };
  const pool = getPool();
  t.mock.method(pool, "query", run);
  t.mock.method(pool, "connect", async () => ({ query: run, release() {} }));
  return log;
}
const events = (log) => log.filter((l) => /insert into commerce\.event_outbox/.test(l.sql)).map((l) => ({ type: l.params[0], aggregateId: l.params[1], payload: JSON.parse(l.params[3]) }));
const updatesOfOrders = (log) => log.filter((l) => /^\s*update commerce\.orders/i.test(l.sql));

test("shipping moves a paid order to shipped, once, and never touches an order that is not paid", async (t) => {
  t.mock.method(globalThis, "fetch", async () => Response.json({ artistId: "artist-1", widthCm: 10, heightCm: 10 }));
  const log = db(t, [
    { match: /from commerce\.shipments where order_id/, rows: [] },
    { match: /^\s*select o\.id::text, o\.artwork_id/i, rows: [{ id: "o1", artwork_id: "a1", shipping_address: ORDER.shipping_address }] },
    { match: /insert into commerce\.shipments/, rows: [{ id: "s1" }] },
  ]);
  const shipment = await shipOrder("o1", "artist-1", CORRELATION);
  assert.equal(shipment?.id, "s1");
  const [update] = updatesOfOrders(log);
  assert.match(update.sql, /status = 'shipped'/);
  assert.match(update.sql, /coalesce\(shipped_at, now\(\)\)/);
  assert.match(update.sql, /and status = 'paid'/);
  assert.doesNotMatch(update.sql, /'completed'/);
  assert.deepEqual(events(log).map((e) => e.type), ["OrderShipped"]);
});

test("shipping again hands back the shipment and changes nothing (a completed order is never moved back)", async (t) => {
  t.mock.method(globalThis, "fetch", async () => Response.json({ artistId: "artist-1", widthCm: 10, heightCm: 10 }));
  const log = db(t, [
    { match: /from commerce\.shipments where order_id/, rows: [{ id: "s1", carrier: "GHN", tracking_number: "T1", tracking_url: null, label_url: null, status: "in_transit" }] },
    { match: /^\s*select o\.id::text, o\.artwork_id/i, rows: [{ id: "o1", artwork_id: "a1", shipping_address: ORDER.shipping_address }] },
  ]);
  const shipment = await shipOrder("o1", "artist-1", CORRELATION);
  assert.equal(shipment?.trackingNumber, "T1");
  assert.equal(updatesOfOrders(log).length, 0);
  assert.equal(events(log).length, 0);
});

test("the buyer's confirmation completes a shipped order and says so once", async (t) => {
  const log = db(t, [{ match: /^\s*update commerce\.orders/i, rows: [{ ...ORDER, status: "completed", completed_at: "2026-11-15T12:00:00Z" }] }]);
  const order = await confirmReceived("o1", "b1", CORRELATION);
  assert.equal(order?.status, "completed");
  assert.equal(order?.completedAt, "2026-11-15T12:00:00.000Z"); // normalised to ISO
  const [update] = updatesOfOrders(log);
  assert.match(update.sql, /completed_at = now\(\)/);
  assert.match(update.sql, /buyer_id = \$2::uuid/);
  assert.match(update.sql, /status = 'shipped'/);
  assert.deepEqual(events(log), [{ type: "OrderCompleted", aggregateId: "o1", payload: { orderId: "o1", completedBy: "buyer" } }]);
});

test("confirming an order that is already completed answers with it and emits nothing (a double click, or the sweep got there first)", async (t) => {
  const log = db(t, [
    { match: /^\s*update commerce\.orders/i, rows: [] },
    { match: /^\s*select .* from commerce\.orders/is, rows: [{ ...ORDER, status: "completed", completed_at: "2026-11-14T00:00:00Z" }] },
  ]);
  const order = await confirmReceived("o1", "b1", CORRELATION);
  assert.equal(order?.status, "completed");
  assert.equal(events(log).length, 0);
});

test("confirming someone else's order, or one that was never shipped, answers null", async (t) => {
  db(t, [{ match: /./, rows: [] }]);
  assert.equal(await confirmReceived("o1", "someone-else", CORRELATION), null);
});

test("the sweep completes shipped orders past the cutoff, skips ones with a pending return, and emits one event each", async (t) => {
  const cutoff = new Date("2026-11-13T12:00:00Z");
  const log = db(t, [{ match: /^\s*update commerce\.orders/i, rows: [{ id: "o1" }, { id: "o2" }] }]);
  assert.deepEqual(await autoCompleteShippedOrders(cutoff, CORRELATION), ["o1", "o2"]);
  const [update] = updatesOfOrders(log);
  assert.match(update.sql, /status = 'shipped'/);
  assert.match(update.sql, /shipped_at <= \$1/);
  assert.match(update.sql, /\(return_status is null or return_status = 'rejected'\)/);
  assert.deepEqual(update.params, [cutoff]);
  assert.deepEqual(events(log).map((e) => [e.type, e.aggregateId, e.payload.completedBy]), [["OrderCompleted", "o1", "system"], ["OrderCompleted", "o2", "system"]]);
});

test("a sweep with nothing to complete emits nothing", async (t) => {
  const log = db(t, [{ match: /./, rows: [] }]);
  assert.deepEqual(await autoCompleteShippedOrders(new Date(), CORRELATION), []);
  assert.equal(events(log).length, 0);
});

test("a return can be requested on a shipped order, and says so with its reason", async (t) => {
  const log = db(t, [
    { match: /^\s*select .* from commerce\.orders .*for update/is, rows: [ORDER] },
    { match: /^\s*update commerce\.orders/i, rows: [{ ...ORDER, return_status: "requested" }] },
  ]);
  const result = await requestReturn("o1", "b1", "arrived cracked", CORRELATION, NOW);
  assert.equal(result.order?.returnStatus, "requested");
  assert.match(log.find((l) => /for update/i.test(l.sql)).sql, /buyer_id = \$2::uuid/);
  assert.deepEqual(events(log), [{ type: "ReturnRequested", aggregateId: "o1", payload: { orderId: "o1", buyerId: "b1", reason: "arrived cracked" } }]);
});

test("a return is refused outside the 7 days, for a second time, before shipping, and for someone else's order, with no event and no update", async (t) => {
  const cases = [
    [{ ...ORDER, status: "completed", completed_at: daysAgo(8) }, "WINDOW_CLOSED"],
    [{ ...ORDER, status: "completed", completed_at: daysAgo(1), return_status: "rejected" }, "ALREADY_REQUESTED"],
    [{ ...ORDER, status: "paid", shipped_at: null }, "NOT_YET_SHIPPED"],
  ];
  for (const [row, refusal] of cases) {
    const log = db(t, [{ match: /^\s*select .* from commerce\.orders .*for update/is, rows: [row] }]);
    assert.deepEqual(await requestReturn("o1", "b1", "x", CORRELATION, NOW), { refusal });
    assert.equal(events(log).length, 0);
    assert.equal(updatesOfOrders(log).length, 0);
    t.mock.restoreAll();
  }
  db(t, [{ match: /./, rows: [] }]);
  assert.deepEqual(await requestReturn("o1", "someone-else", "x", CORRELATION, NOW), { refusal: "NOT_FOUND" });
});

test("a decision is recorded only on a requested return", async (t) => {
  const log = db(t, [{ match: /^\s*update commerce\.orders/i, rows: [{ ...ORDER, return_status: "approved" }] }]);
  const result = await applyReturnDecision("o1", true);
  assert.equal(result.order?.returnStatus, "approved");
  const [update] = updatesOfOrders(log);
  assert.match(update.sql, /return_status = 'requested'/);
  assert.deepEqual(update.params, ["o1", true]);
  t.mock.restoreAll();
  db(t, [{ match: /./, rows: [] }]);
  assert.deepEqual(await applyReturnDecision("o1", false), { refusal: "NO_REQUEST" });
});

test("deciding a return the same way again answers with the order (a retry); the opposite way is refused", async (t) => {
  const handlers = [
    { match: /^\s*update commerce\.orders/i, rows: [] },
    { match: /^\s*select .* from commerce\.orders/is, rows: [{ ...ORDER, return_status: "approved" }] },
  ];
  db(t, handlers);
  assert.equal((await applyReturnDecision("o1", true)).order?.returnStatus, "approved");
  assert.deepEqual(await applyReturnDecision("o1", false), { refusal: "DECIDED_DIFFERENTLY" });
  t.mock.restoreAll();
  db(t, [{ match: /^\s*update commerce\.orders/i, rows: [] }, { match: /^\s*select .* from commerce\.orders/is, rows: [{ ...ORDER, return_status: null }] }]);
  assert.deepEqual(await applyReturnDecision("o1", true), { refusal: "NO_REQUEST" });
});
