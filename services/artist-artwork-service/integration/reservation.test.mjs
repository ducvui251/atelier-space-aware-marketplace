import assert from "node:assert/strict";
import test from "node:test";
import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import { getPool, query, transaction } from "@atelier/persistence";
import { commitReservation, releaseExpiredReservations, reserveArtwork, updatePersistedArtworkVerification } from "../src/infrastructure/catalog-repository.ts";

test("two buyers cannot reserve the same artwork; expiry restores inventory and rejects confirmation", async (t) => {
  process.env.DATABASE_URL = process.env.ARTWORK_TEST_DATABASE_URL;
  assert.equal(new URL(process.env.DATABASE_URL).pathname, "/atelier_test");
  assert.equal(new URL(process.env.TEST_ADMIN_DATABASE_URL).pathname, "/atelier_test");
  const admin = new Pool({ connectionString: process.env.TEST_ADMIN_DATABASE_URL });
  t.after(async () => { await admin.end(); await getPool().end(); });
  const userId = randomUUID(), artistId = randomUUID(), artworkId = randomUUID();
  await admin.query("insert into account.users (id, auth_user_id, full_name, email, role) values ($1, $1, 'Test Artist', $2, 'artist')", [userId, `${userId}@example.invalid`]);
  await admin.query("insert into artist_artwork.artist_profiles (id, user_id, display_name) values ($1, $2, 'Test Artist')", [artistId, userId]);
  await admin.query("insert into artist_artwork.artworks (id, artist_id, title, price, width_cm, height_cm, edition_type, orientation, verification_status) values ($1, $2, 'Test Work', 10, 20, 30, 'original', 'portrait', 'verified')", [artworkId, artistId]);
  const outcomes = await Promise.all([reserveArtwork(artworkId, randomUUID(), randomUUID()), reserveArtwork(artworkId, randomUUID(), randomUUID())]);
  assert.equal(outcomes.filter(Boolean).length, 1);
  const winner = outcomes.find(Boolean);
  await query("update artist_artwork.inventory_reservations set expires_at = now() - interval '1 second' where id = $1", [winner.id]);
  assert.equal(await commitReservation(winner.id, randomUUID()), false);
  assert.ok(await releaseExpiredReservations() >= 1);
  assert.equal((await query("select availability from artist_artwork.artworks where id = $1", [artworkId]))[0].availability, "available");
  const eventId = randomUUID();
  await assert.rejects(transaction(async (client) => {
    await client.query("insert into artist_artwork.processed_events (event_id, event_type) values ($1, 'ArtworkVerified')", [eventId]);
    const updated = await updatePersistedArtworkVerification(artworkId, { status: "rejected" }, randomUUID(), { emitEvent: false, client });
    assert.equal(updated.verificationStatus, "rejected");
    throw new Error("Failure after verification update");
  }), /Failure after verification update/);
  assert.equal((await query("select verification_status from artist_artwork.artworks where id = $1", [artworkId]))[0].verification_status, "verified");
  assert.equal((await query("select count(*)::int as n from artist_artwork.processed_events where event_id = $1", [eventId]))[0].n, 0);
  const retried = await reserveArtwork(artworkId, randomUUID(), randomUUID());
  assert.equal(await commitReservation(retried.id, randomUUID()), true);
  assert.equal(await commitReservation(retried.id, randomUUID()), true);
  assert.equal((await query("select count(*)::int n from artist_artwork.event_outbox where event_type='ArtworkSold' and aggregate_id=$1", [artworkId]))[0].n, 1);
});
