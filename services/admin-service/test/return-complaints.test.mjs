import assert from "node:assert/strict";
import test from "node:test";
import { InternalServiceError } from "@atelier/config/service-client";
import { getPool } from "@atelier/persistence";
import { decideReturn, openReturnComplaint } from "../src/infrastructure/return-complaints.ts";
import { createComplaint, markOrderFeedCompleted, markOrderFeedShipped } from "../src/infrastructure/admin-repository.ts";

const ORDER = "00000000-0000-4000-8000-0000000000a1";
const BUYER = "00000000-0000-4000-8000-0000000000b1";
const openReturn = { kind: "return", orderId: ORDER, status: "open" };

test("a requested return becomes a complaint of kind return from the buyer, on that order", async () => {
  const made = [];
  const client = { marker: "tx" };
  await openReturnComplaint({ orderId: ORDER, buyerId: BUYER, reason: "arrived cracked" }, client, async (input, c) => { made.push({ input, c }); });
  assert.deepEqual(made, [{ input: { authUserId: BUYER, orderId: ORDER, reason: "arrived cracked", kind: "return" }, c: client }]);
});

test("approving an open return tells Commerce approved: true; rejecting says false", async () => {
  const calls = [];
  const post = async (service, path, options) => { calls.push({ service, path, options }); return {}; };
  assert.equal(await decideReturn(openReturn, "resolved", "trace", post), "ok");
  assert.equal(await decideReturn(openReturn, "rejected", "trace", post), "ok");
  assert.deepEqual(calls.map((c) => [c.service, c.path, c.options.body]), [
    ["commerce", `/v1/commerce/orders/${ORDER}/return-decision`, { approved: true }],
    ["commerce", `/v1/commerce/orders/${ORDER}/return-decision`, { approved: false }],
  ]);
  assert.equal(calls[0].options.method, "POST");
  assert.equal(calls[0].options.correlationId, "trace");
});

test("a 409 from Commerce means the order disagrees (decided the other way, or nothing to decide): the complaint is not resolved", async () => {
  const post = async () => { throw new InternalServiceError("conflict", "commerce", 409, "c"); };
  assert.equal(await decideReturn(openReturn, "resolved", "trace", post), "decided");
});

test("any other Commerce failure keeps the complaint open (false), so the admin can try again", async () => {
  for (const error of [new InternalServiceError("down", "commerce", 502, "c"), new Error("network")]) {
    assert.equal(await decideReturn(openReturn, "resolved", "trace", async () => { throw error; }), "unavailable");
  }
});

test("only an open return complaint with an order reaches Commerce; others are not Commerce's business", async () => {
  const post = async () => { throw new Error("must not be called"); };
  for (const complaint of [{ kind: "report", orderId: ORDER, status: "open" }, { kind: "return", status: "open" }, { kind: "ai_flag_dispute", status: "open" }, null]) {
    assert.equal(await decideReturn(complaint, "resolved", "trace", post), "ok");
  }
});

function pool(t) {
  process.env.DATABASE_URL = "postgres://unit:unit@localhost/unit";
  const queries = [];
  t.mock.method(getPool(), "query", async (sql, params) => { queries.push({ sql, params }); return { rows: [{ id: "c1", order_id: ORDER, reporter_id: BUYER, reason: "r", status: "open", kind: "return" }] }; });
  return queries;
}

test("an order completing marks the admin's order feed completed", async (t) => {
  const queries = pool(t);
  await markOrderFeedCompleted({ orderId: ORDER });
  assert.match(queries[0].sql, /update admin\.order_feed set status = 'completed'/);
  assert.deepEqual(queries[0].params, [ORDER]);
});

test("a return complaint is stored with its kind and announced to the admins as Return requested", async (t) => {
  const queries = pool(t);
  const complaint = await createComplaint({ authUserId: BUYER, orderId: ORDER, reason: "arrived cracked", kind: "return" });
  assert.equal(complaint.kind, "return");
  assert.equal(queries[0].params[5], "return");
  assert.match(JSON.stringify(queries[1].params), /Return requested/);
});

test("a return that was already approved or rejected cannot be decided again (the order would disagree with the complaint)", async () => {
  const post = async () => { throw new Error("must not be called"); };
  for (const status of ["resolved", "rejected"]) {
    assert.equal(await decideReturn({ kind: "return", orderId: ORDER, status }, "rejected", "trace", post), "decided");
  }
});

test("a late OrderShipped never moves a completed order's feed row back to shipped", async (t) => {
  const queries = pool(t);
  await markOrderFeedShipped({ orderId: ORDER });
  assert.match(queries[0].sql, /update admin\.order_feed set status = 'shipped'/);
  assert.match(queries[0].sql, /status <> 'completed'/);
  assert.deepEqual(queries[0].params, [ORDER]);
});
