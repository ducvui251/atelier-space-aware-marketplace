import assert from "node:assert/strict";
import test from "node:test";
import { TopViewedQuerySchema } from "@atelier/contracts";

test("top-viewed query defaults to the last 30 days and 8 items", () => {
  assert.deepEqual(TopViewedQuerySchema.parse({}), { days: 30, limit: 8 });
});
test("top-viewed query coerces query-string values", () => {
  assert.deepEqual(TopViewedQuerySchema.parse({ days: "7", limit: "12" }), { days: 7, limit: 12 });
});
test("top-viewed query rejects out-of-range values", () => {
  assert.equal(TopViewedQuerySchema.safeParse({ days: "0" }).success, false);
  assert.equal(TopViewedQuerySchema.safeParse({ days: "366" }).success, false);
  assert.equal(TopViewedQuerySchema.safeParse({ limit: "13" }).success, false);
});
