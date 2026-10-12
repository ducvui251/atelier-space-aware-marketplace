import assert from "node:assert/strict";
import test from "node:test";
import { getPool } from "@atelier/persistence";
import { listCart } from "../src/infrastructure/cart-repository.ts";
import { findPendingOrderArtworkIds, findOpenCheckoutSessionByOrder } from "../src/infrastructure/commerce-repository.ts";
import { listOrdersByIds } from "../src/infrastructure/order-repository.ts";

test("reads under the checkout advisory lock reuse its client instead of exhausting the pool", async t => {
  process.env.DATABASE_URL = "postgres://unit:unit@localhost/unit";
  const pool = getPool();
  t.after(() => pool.end());
  t.mock.method(pool, "query", async () => { throw new Error("Attempted a second pool connection while holding the checkout lock"); });
  const client = { query: async () => ({ rows: [] }) };
  assert.deepEqual(await listCart("buyer", client), []);
  assert.deepEqual(await findPendingOrderArtworkIds("buyer", ["artwork"], client), []);
  assert.equal(await findOpenCheckoutSessionByOrder("order", "buyer", client), null);
  assert.deepEqual(await listOrdersByIds(["order"], client), []);
});
