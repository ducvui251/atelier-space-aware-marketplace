import assert from "node:assert/strict";
import test from "node:test";
import { getPool } from "@atelier/persistence";
import { listArtistOrders } from "../src/infrastructure/order-actions-repository.ts";

test("artist orders preserve ownership, correlation, payment filters and shipment links", async t => {
  process.env.DATABASE_URL = "postgres://unit:unit@localhost/unit";
  process.env.ARTIST_ARTWORK_SERVICE_URL = "http://artist-artwork.invalid";
  const pool = getPool();
  const calls = [];
  const artworkIds = ["11111111-1111-4111-8111-111111111111"];
  const fetch = t.mock.method(globalThis, "fetch", async (url, options) => {
    calls.push({ url, options });
    return Response.json({ items: artworkIds.map(id => ({ id })) });
  });
  const queries = [];
  t.mock.method(pool, "query", async (sql, params) => {
    queries.push({ sql, params });
    return { rows: [{ id: "order", buyer_id: "buyer", artwork_id: artworkIds[0], total_amount: "10", payment_status: "success", shipment_id: "shipment", shipment_status: "in_transit", tracking_url: "https://example.com/track", label_url: "https://example.com/label" }] };
  });
  const items = await listArtistOrders("owned-artist", "received", "trace-id");
  assert.match(calls[0].url, /artistId=owned-artist/);
  assert.doesNotMatch(calls[0].url, /[?&](page|limit)=/);
  assert.equal(calls[0].options.headers["x-correlation-id"], "trace-id");
  assert.deepEqual(queries[0].params, [artworkIds]);
  assert.match(queries[0].sql, /p.status = 'success' and o.status not in/);
  assert.match(queries[0].sql, /p.method = 'cod' and p.status = 'pending' and o.status in \('paid', 'shipped'\)/, "a placed COD order counts as received, like the dashboard");
  assert.equal(items[0].paymentStatus, "success");
  assert.equal(items[0].shipment.trackingUrl, "https://example.com/track");
  assert.equal(items[0].shipment.labelUrl, "https://example.com/label");
  fetch.mock.mockImplementation(async () => Response.json({ items: [] }));
  assert.deepEqual(await listArtistOrders("empty-artist"), []);
  assert.equal(queries.length, 1);
  fetch.mock.mockImplementation(async () => { throw new Error("service unavailable"); });
  await assert.rejects(listArtistOrders("owned-artist"), /service unavailable/);
});
