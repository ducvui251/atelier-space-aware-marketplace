import assert from "node:assert/strict";
import test from "node:test";
import { TopSellersQuerySchema } from "@atelier/contracts";
import { getPool } from "@atelier/persistence";
import { getCommerceStats, getOrderOutcomes, outcomeWindows } from "../src/infrastructure/order-repository.ts";

function mockPool(t, rowsFor) {
  process.env.DATABASE_URL = "postgres://unit:unit@localhost/unit";
  const queries = [];
  t.mock.method(getPool(), "query", async (sql, params) => {
    queries.push({ sql, params });
    return { rows: rowsFor(sql) };
  });
  return queries;
}

test("an order cancelled after a successful payment counts only as paid, and only the two windows are scanned", async (t) => {
  const queries = mockPool(t, () => [{ cur_paid: "5", cur_cancelled: "2", prev_paid: "4", prev_cancelled: "1" }]);
  const result = await getOrderOutcomes(new Date("2026-10-27T15:00:00Z"));
  assert.deepEqual(result, { current: { paid: 5, cancelled: 2 }, previous: { paid: 4, cancelled: 1 } });
  assert.match(queries[0].sql, /o\.status = 'cancelled' and p\.status is distinct from 'success'/);
  assert.match(queries[0].sql, /where \(o\.created_at at time zone 'UTC'\) >= \$3::date/);
  assert.deepEqual(queries[0].params, ["2026-09-28", "2026-10-27", "2026-08-29", "2026-09-27"]);
});

test("the sidebar's light stats skip the outcomes scan; the dashboard asks for it", async (t) => {
  const queries = mockPool(t, (sql) => (/cur_paid/.test(sql) ? [{ cur_paid: "1", cur_cancelled: "0", prev_paid: "0", prev_cancelled: "0" }] : []));
  const light = await getCommerceStats();
  assert.equal(light.orderOutcomes, null);
  assert.equal(queries.some((q) => /cur_paid/.test(q.sql)), false);
  const full = await getCommerceStats({ outcomes: true });
  assert.equal(full.orderOutcomes.current.paid, 1);
});

test("the two outcome windows are 30 UTC days each, contiguous, ending today", () => {
  assert.deepEqual(outcomeWindows(new Date("2026-10-27T15:00:00Z")), {
    current: { from: "2026-09-28", to: "2026-10-27" },
    previous: { from: "2026-08-29", to: "2026-09-27" },
  });
});

test("the time of day does not move the windows", () => {
  const expected = outcomeWindows(new Date("2026-10-27T15:00:00Z"));
  assert.deepEqual(outcomeWindows(new Date("2026-10-27T00:00:00Z")), expected);
  assert.deepEqual(outcomeWindows(new Date("2026-10-27T23:59:59Z")), expected);
});

test("top sellers query defaults to 100 and refuses 0 or more than 100", () => {
  assert.equal(TopSellersQuerySchema.parse({ from: "2026-09-28", to: "2026-10-27" }).limit, 100);
  assert.equal(TopSellersQuerySchema.safeParse({ from: "2026-09-28", to: "2026-10-27", limit: 0 }).success, false);
  assert.equal(TopSellersQuerySchema.safeParse({ from: "2026-09-28", to: "2026-10-27", limit: 101 }).success, false);
  assert.equal(TopSellersQuerySchema.safeParse({ from: "nope", to: "2026-10-27" }).success, false);
});

test("revenue counts a placed cash-on-delivery order before the cash is collected, but not a cancelled or refunded one", async (t) => {
  const queries = mockPool(t, () => [{ total_orders: "3", revenue: "581", paid_orders: "2", awaiting_payment: "0" }]);
  assert.equal((await getCommerceStats()).revenue, 581);
  assert.match(queries[0].sql, /p\.method = 'cod' and p\.status = 'pending' and o\.status in \('paid', 'shipped'\)/);
});
