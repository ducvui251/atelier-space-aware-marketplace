import assert from "node:assert/strict";
import test from "node:test";
import { AdminOrdersQuerySchema } from "@atelier/contracts";
import { orderSearchCondition } from "../src/infrastructure/order-repository.ts";

const id = "00000000-0000-4000-8000-000000000001";

test("search matches the start of the order id and any part of the buyer name on the order", () => {
  const { sql, params } = orderSearchCondition("maria", [], 3);
  assert.match(sql, /o\.id::text ilike \$4 \|\| '%'/);
  assert.match(sql, /shipping_address->>'fullName' ilike '%' \|\| \$4 \|\| '%'/);
  assert.deepEqual(params, ["maria"]);
});

test("artworks whose title matched are searched too, with their own parameter", () => {
  const { sql, params } = orderSearchCondition("autumn", [id], 0);
  assert.match(sql, /o\.artwork_id = any\(\$2::uuid\[\]\)/);
  assert.deepEqual(params, ["autumn", [id]]);
});

test("% and _ are searched literally, not as wildcards", () => {
  assert.deepEqual(orderSearchCondition("50%_off", [], 0).params, ["50\\%\\_off"]);
});

test("the query schema accepts a bounded search text and a list of artwork ids", () => {
  assert.equal(AdminOrdersQuerySchema.safeParse({ q: "x".repeat(101) }).success, false);
  assert.equal(AdminOrdersQuerySchema.safeParse({ q: "   " }).success, false);
  const parsed = AdminOrdersQuerySchema.parse({ q: " maria ", artworkIds: `${id},${id}` });
  assert.equal(parsed.q, "maria");
  assert.deepEqual(parsed.artworkIds, [id, id]);
  assert.equal(AdminOrdersQuerySchema.safeParse({ artworkIds: "nope" }).success, false);
});
