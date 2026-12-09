import assert from "node:assert/strict";
import test from "node:test";
import { getPool } from "@atelier/persistence";
import { listOrders } from "../src/infrastructure/order-repository.ts";
import { listArtistOrders } from "../src/infrastructure/order-actions-repository.ts";

const BASE = { id: "o1", buyer_id: "b1", artwork_id: "a1", edition_type: "original", total_amount: "10", currency: "USD", status: "shipped", created_at: "2026-11-01T00:00:00Z", shipping_address: {}, shipment_id: null, payment_status: "success" };
const TIMELINE = { shipped_at: "2026-11-02 00:00:00.123456+00", completed_at: "2026-11-04 07:30:00+00", return_status: "requested" }; // Postgres ::text

function setup(t, row) {
  process.env.DATABASE_URL = "postgres://unit:unit@localhost/unit";
  process.env.ARTIST_ARTWORK_SERVICE_URL = "http://artist-artwork.invalid";
  t.mock.method(globalThis, "fetch", async () => Response.json({ items: [{ id: "a1" }] }));
  const queries = [];
  t.mock.method(getPool(), "query", async (sql, params) => {
    queries.push({ sql, params });
    return { rows: [row] };
  });
  return queries;
}

test("a buyer's orders carry when they shipped and completed and where a return stands", async (t) => {
  const queries = setup(t, { ...BASE, ...TIMELINE });
  const [order] = await listOrders("b1");
  assert.equal(order.shippedAt, "2026-11-02T00:00:00.123Z"); // ISO, so every browser can parse it
  assert.equal(order.completedAt, "2026-11-04T07:30:00.000Z");
  assert.equal(order.returnStatus, "requested");
  for (const column of ["shipped_at", "completed_at", "return_status"]) assert.match(queries[0].sql, new RegExp(column));
});

test("an order that has none of them has none of those keys", async (t) => {
  setup(t, { ...BASE, shipped_at: null, completed_at: null, return_status: null });
  const [order] = await listOrders("b1");
  for (const key of ["shippedAt", "completedAt", "returnStatus"]) assert.equal(key in order, false, key);
});

test("an artist's orders carry them too", async (t) => {
  const queries = setup(t, { ...BASE, ...TIMELINE });
  const [order] = await listArtistOrders("artist-1");
  assert.equal(order.shippedAt, "2026-11-02T00:00:00.123Z");
  assert.equal(order.returnStatus, "requested");
  for (const column of ["shipped_at", "completed_at", "return_status"]) assert.match(queries[0].sql, new RegExp(column));
});

test("a shipped order says when it completes by itself, by the server's setting (48 h unless ORDER_AUTO_COMPLETE_HOURS says otherwise)", async (t) => {
  setup(t, { ...BASE, ...TIMELINE, return_status: null, completed_at: null, status: "shipped" });
  const [order] = await listOrders("b1");
  assert.equal(order.autoCompletesAt, "2026-11-04T00:00:00.123Z");
  t.mock.restoreAll();
  process.env.ORDER_AUTO_COMPLETE_HOURS = "24";
  t.after(() => { delete process.env.ORDER_AUTO_COMPLETE_HOURS; });
  setup(t, { ...BASE, ...TIMELINE, return_status: null, completed_at: null, status: "shipped" });
  assert.equal((await listOrders("b1"))[0].autoCompletesAt, "2026-11-03T00:00:00.123Z");
});

test("no completion time is given for a completed order, a return waiting or approved, or a refunded payment", async (t) => {
  for (const extra of [{ status: "completed" }, { return_status: "requested" }, { return_status: "approved" }, { payment_status: "refunded", return_status: null }]) {
    setup(t, { ...BASE, ...TIMELINE, status: "shipped", completed_at: null, ...extra });
    assert.equal("autoCompletesAt" in (await listOrders("b1"))[0], false, JSON.stringify(extra));
    t.mock.restoreAll();
  }
});

test("a buyer's order carries their own review, and one without a review has no review key", async (t) => {
  const queries = setup(t, { ...BASE, review_rating: 4, review_comment: "Lovely print" });
  assert.deepEqual((await listOrders("b1"))[0].review, { rating: 4, comment: "Lovely print" });
  assert.match(queries[0].sql, /commerce\.reviews/);
  t.mock.restoreAll();
  setup(t, { ...BASE, review_rating: 5, review_comment: null });
  assert.deepEqual((await listOrders("b1"))[0].review, { rating: 5 });
  t.mock.restoreAll();
  setup(t, { ...BASE, review_rating: null, review_comment: null });
  assert.equal("review" in (await listOrders("b1"))[0], false);
});

test("the buyer's orders carry the payment status, so a refunded order can be shown as refunded", async (t) => {
  const queries = setup(t, { ...BASE, payment_status: "refunded" });
  assert.equal((await listOrders("b1"))[0].paymentStatus, "refunded");
  assert.match(queries[0].sql, /commerce\.payments/);
});
