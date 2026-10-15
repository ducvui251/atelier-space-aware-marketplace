import assert from "node:assert/strict";
import test from "node:test";
import { getPool } from "@atelier/persistence";
import { listPersistedArtistArtworks } from "../src/infrastructure/catalog-repository.ts";

test("artist pagination retains search, clamps empty pages, and returns all statuses", async t => {
  process.env.DATABASE_URL = "postgres://unit:unit@localhost/unit";
  const pool = getPool();
  const queries = [];
  t.mock.method(pool, "query", async (sql, params) => {
    queries.push({ sql, params });
    return { rows: sql.includes("count(*)") ? [{ count: "25" }] : [] };
  });
  const result = await listPersistedArtistArtworks("11111111-1111-4111-8111-111111111111", { page: 99, limit: 24, q: "blue" });
  assert.equal(result.page, 2);
  assert.equal(result.total, 25);
  assert.equal(result.totalPages, 2);
  assert.equal(result.hasNextPage, false);
  assert.match(queries[1].sql, /a\.artist_id = \$1::uuid/);
  assert.match(queries[1].sql, /a\.title ilike \$2/);
  assert.match(queries[1].sql, /created_at desc, a\.id desc/);
  assert.doesNotMatch(queries[1].sql, /verification_status =/);
  assert.deepEqual(queries[1].params.slice(1), ["%blue%", 24, 24]);
  queries.length = 0;
  await listPersistedArtistArtworks("11111111-1111-4111-8111-111111111111");
  assert.doesNotMatch(queries[1].sql, /offset/);
});
