import assert from "node:assert/strict";
import test from "node:test";
import { getPool } from "@atelier/persistence";
import { ComplaintResolvedNotifyRequestSchema } from "@atelier/contracts";
import { notifyComplaintResolved } from "../src/infrastructure/recommendation-repository.ts";

const uid = "11111111-1111-4111-8111-111111111111";
const base = { reporterId: uid, complaintId: "22222222-2222-4222-8222-222222222222", status: "resolved" };

test("the request accepts resolved and rejected, not open", () => {
  assert.equal(ComplaintResolvedNotifyRequestSchema.safeParse(base).success, true);
  assert.equal(ComplaintResolvedNotifyRequestSchema.safeParse({ ...base, status: "rejected", note: "No damage seen", orderId: null }).success, true);
  assert.equal(ComplaintResolvedNotifyRequestSchema.safeParse({ ...base, status: "open" }).success, false);
});

test("the request rejects a non-uuid reporter and a note over 1000 characters", () => {
  assert.equal(ComplaintResolvedNotifyRequestSchema.safeParse({ ...base, reporterId: "someone" }).success, false);
  assert.equal(ComplaintResolvedNotifyRequestSchema.safeParse({ ...base, note: "x".repeat(1001) }).success, false);
  assert.equal(ComplaintResolvedNotifyRequestSchema.safeParse({ ...base, note: "x".repeat(1000) }).success, true);
});

test("notifyComplaintResolved inserts one buyer row keyed by complaint and status, and reports whether it was new", async (t) => {
  process.env.DATABASE_URL = "postgres://unit:unit@localhost/unit";
  const pool = getPool();
  const calls = [];
  let rows = [{ id: "n1" }];
  t.mock.method(pool, "query", async (sql, params) => { calls.push({ sql, params }); return { rows }; });
  assert.equal(await notifyComplaintResolved({ ...base, orderId: "33333333-3333-4333-8333-333333333333", note: "Refunded" }), true);
  assert.match(calls[0].sql, /'buyer'/);
  assert.match(calls[0].sql, /'complaint_resolved'/);
  assert.match(calls[0].sql, /on conflict do nothing/);
  assert.equal(calls[0].params[0], uid);
  assert.equal(calls[0].params.at(-1), `${base.complaintId}:resolved`);
  rows = [];
  assert.equal(await notifyComplaintResolved(base), false);
});
