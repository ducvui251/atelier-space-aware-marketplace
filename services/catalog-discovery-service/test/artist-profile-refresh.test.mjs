import assert from "node:assert/strict";
import test from "node:test";
import { refreshArtistProfile } from "../src/infrastructure/artist-profile-refresh.ts";

test("late profile events use canonical names under the same lock and transaction as reconciliation", async () => {
  const id = "11111111-1111-4111-8111-111111111111";
  const calls = [];
  const client = { async query(sql, params) { calls.push({ sql, params }); return { rows: [] }; } };
  const source = async (artistId, correlationId) => {
    assert.match(calls.at(-1).sql, /pg_advisory_xact_lock/);
    assert.equal(artistId, id);
    assert.equal(correlationId, "trace-id");
    return { id, displayName: "Current name" };
  };
  const payload = { artistId: id, userId: id, displayName: "Old name", profileVersion: "2025-01-01T00:00:00.000Z" };
  await refreshArtistProfile(payload, client, "trace-id", source);
  await refreshArtistProfile(payload, client, "trace-id", source);
  assert.deepEqual(calls.filter(call => call.sql.includes("jsonb_set")).map(call => call.params), [[id, "Current name"], [id, "Current name"]]);
  const before = calls.length;
  await refreshArtistProfile({}, client, "trace-id", source);
  assert.equal(calls.length, before);
  await assert.rejects(refreshArtistProfile(payload, client, "trace-id", async () => { throw new Error("unavailable"); }), /unavailable/);
  assert.equal(calls.filter(call => call.sql.includes("jsonb_set")).length, 2);
});
