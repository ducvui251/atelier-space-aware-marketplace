import assert from "node:assert/strict";
import test from "node:test";
import { randomUUID } from "node:crypto";
import { getPool } from "@atelier/persistence";
import { ArtworkIdsQuerySchema } from "@atelier/contracts";
import { listPersistedArtworksByIds } from "../src/infrastructure/catalog-repository.ts";

const uuids = (n) => Array.from({ length: n }, () => randomUUID());

test("ArtworkIdsQuerySchema accepts one uuid and a comma list of 100", () => {
  const [one] = uuids(1);
  assert.deepEqual(ArtworkIdsQuerySchema.parse({ ids: one }), { ids: [one] });
  const many = uuids(100);
  assert.deepEqual(ArtworkIdsQuerySchema.parse({ ids: many.join(",") }).ids, many);
});

test("ArtworkIdsQuerySchema rejects empty, non-uuid and more than 100 ids", () => {
  assert.equal(ArtworkIdsQuerySchema.safeParse({ ids: "" }).success, false);
  assert.equal(ArtworkIdsQuerySchema.safeParse({ ids: "," }).success, false);
  assert.equal(ArtworkIdsQuerySchema.safeParse({ ids: "not-a-uuid" }).success, false);
  assert.equal(ArtworkIdsQuerySchema.safeParse({ ids: `${randomUUID()},nope` }).success, false);
  assert.equal(ArtworkIdsQuerySchema.safeParse({ ids: uuids(101).join(",") }).success, false);
  assert.equal(ArtworkIdsQuerySchema.safeParse({}).success, false);
});

test("ArtworkIdsQuerySchema ignores empty segments", () => {
  const [a, b] = uuids(2);
  assert.deepEqual(ArtworkIdsQuerySchema.parse({ ids: `${a},,${b}` }).ids, [a, b]);
});

test("listPersistedArtworksByIds queries only the given ids and applies the verified filter unless asked otherwise", async t => {
  process.env.DATABASE_URL = "postgres://unit:unit@localhost/unit";
  const pool = getPool();
  const queries = [];
  t.mock.method(pool, "query", async (sql, params) => { queries.push({ sql, params }); return { rows: [] }; });
  assert.deepEqual(await listPersistedArtworksByIds([]), []);
  assert.equal(queries.length, 0);
  const ids = uuids(2);
  await listPersistedArtworksByIds(ids);
  assert.match(queries[0].sql, /a\.id = any\(\$1::uuid\[\]\)/);
  assert.match(queries[0].sql, /a\.verification_status = 'verified'/);
  assert.deepEqual(queries[0].params, [ids]);
  await listPersistedArtworksByIds(ids, { includeAllStatuses: true });
  assert.match(queries[1].sql, /a\.id = any\(\$1::uuid\[\]\)/);
  assert.doesNotMatch(queries[1].sql, /verification_status = 'verified'/);
});
