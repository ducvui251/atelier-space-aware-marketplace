import assert from "node:assert/strict";
import test from "node:test";
import { getPool } from "@atelier/persistence";
import { updatePersistedArtistProfile } from "../src/infrastructure/catalog-repository.ts";

test("profile update commits its event with the avatar while preserving shipping and verification", async t => {
  process.env.DATABASE_URL = "postgres://unit:unit@localhost/unit";
  const pool = getPool();
  const id = "11111111-1111-4111-8111-111111111111";
  const row = { id, user_id: "22222222-2222-4222-8222-222222222222", display_name: "Artist", bio: "Bio", image_url: "https://example.com/old.png", verification_status: "verified", origin_postal_code: "12345", origin_country: "US", origin_phone: "123", origin_email: "artist@example.com", origin_state: "CA", updated_at: "2026-10-15T00:00:00.000Z" };
  const calls = [];
  const client = { release() {}, async query(sql, params) {
    calls.push({ sql, params });
    if (sql.includes("for update")) return { rows: [row] };
    if (sql.startsWith("update artist_artwork.artist_profiles")) return { rows: [{ ...row, image_url: params[4] }] };
    return { rows: [] };
  } };
  t.mock.method(pool, "connect", async () => client);
  t.mock.method(pool, "query", async () => { throw new Error("must reuse the profile transaction"); });
  const updated = await updatePersistedArtistProfile(id, { imageUrl: "https://example.com/new.png" }, id);
  assert.equal(updated.verificationStatus, "verified");
  assert.equal(updated.originCountry, "US");
  const write = calls.find(call => call.sql.startsWith("update artist_artwork.artist_profiles"));
  assert.deepEqual(write.params.slice(5), ["12345", "US", "123", "artist@example.com", "CA"]);
  assert.doesNotMatch(write.sql, /verification_status\s*=/);
  const event = calls.find(call => call.sql.includes("event_outbox"));
  assert.equal(event.params[0], "ArtistProfileUpdated");
  assert.equal(JSON.parse(event.params[3]).imageUrl, updated.imageUrl);
  assert.equal(calls.at(-1).sql, "COMMIT");

  calls.length = 0;
  await updatePersistedArtistProfile(id, { bio: "Updated bio" }, id);
  assert.equal(calls.some(call => call.sql.includes("event_outbox")), false);
});
