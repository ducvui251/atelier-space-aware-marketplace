import assert from "node:assert/strict";
import test from "node:test";
import { getPool, transaction } from "../src/index.ts";

test("transactions commit successful work and roll back failures, always releasing the client", async (t) => {
  const previous = process.env.DATABASE_URL;
  process.env.DATABASE_URL = "postgres://unit:unit@localhost/unit";
  const pool = getPool();
  t.after(async () => { await pool.end(); if (previous === undefined) delete process.env.DATABASE_URL; else process.env.DATABASE_URL = previous; });
  const calls = [];
  const client = { query: async (sql) => { calls.push(sql); }, release: () => calls.push("release") };
  t.mock.method(pool, "connect", async () => client);
  assert.equal(await transaction(async (connection) => { assert.equal(connection, client); await connection.query("mutation"); return 42; }), 42);
  assert.deepEqual(calls, ["BEGIN", "mutation", "COMMIT", "release"]);
  calls.length = 0;
  const failure = new Error("mutation failed");
  await assert.rejects(transaction(async () => { throw failure; }), (e) => e === failure);
  assert.deepEqual(calls, ["BEGIN", "ROLLBACK", "release"]);
  calls.length = 0;
  assert.equal(await transaction(async (connection) => { assert.equal(connection, client); await connection.query("nested mutation"); return 1; }, client), 1);
  assert.deepEqual(calls, ["nested mutation"]);
});
