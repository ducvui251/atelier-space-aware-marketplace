import assert from "node:assert/strict";
import test from "node:test";
import { getPool } from "@atelier/persistence";
import { countVerificationStatuses } from "../src/infrastructure/catalog-repository.ts";

function mockCounts(t, oldest) {
  process.env.DATABASE_URL = "postgres://unit:unit@localhost/unit";
  t.mock.method(getPool(), "query", async (sql) => {
    if (/min\(/.test(sql)) return { rows: [{ oldest: /artist_profiles/.test(sql) ? oldest.artists : oldest.artworks }] };
    if (/artist_profiles/.test(sql)) return { rows: [{ verification_status: "pending", count: "2" }, { verification_status: "verified", count: "13" }] };
    return { rows: [{ verification_status: "pending", count: "9" }, { verification_status: "verified", count: "4644" }, { verification_status: "rejected", count: "52" }] };
  });
}

test("verification counts keep their shape and add when the oldest pending item entered the queue", async (t) => {
  mockCounts(t, { artworks: "2026-10-25T10:00:00Z", artists: "2026-10-26T08:30:00Z" });
  const result = await countVerificationStatuses();
  assert.deepEqual(result.artworks, { pending: 9, verified: 4644, rejected: 52 });
  assert.deepEqual(result.artists, { pending: 2, verified: 13, rejected: 0 });
  assert.deepEqual(result.oldestPendingAt, { artworks: "2026-10-25T10:00:00Z", artists: "2026-10-26T08:30:00Z" });
});

test("nothing pending means no oldest timestamp", async (t) => {
  mockCounts(t, { artworks: null, artists: null });
  assert.deepEqual((await countVerificationStatuses()).oldestPendingAt, { artworks: null, artists: null });
});
