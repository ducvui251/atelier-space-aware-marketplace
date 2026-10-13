import assert from "node:assert/strict";
import test from "node:test";
import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import { FitzArtworkImportRequestSchema, PremadeArtworkImportRequestSchema } from "@atelier/contracts";
import { getPool, query } from "@atelier/persistence";
import { importCuratedArtwork, listImportedArtworks } from "../src/infrastructure/curated-import-repository.ts";
import { findPersistedArtwork, findPersistedArtist, reserveArtwork, releaseReservation, commitReservation } from "../src/infrastructure/catalog-repository.ts";

test("Fitz imports are atomic, deduplicate concurrent retries and preserve purchased inventory", async (t) => {
  process.env.DATABASE_URL = process.env.ARTWORK_TEST_DATABASE_URL;
  assert.equal(new URL(process.env.DATABASE_URL).pathname, "/atelier_test");
  assert.equal(new URL(process.env.TEST_ADMIN_DATABASE_URL).pathname, "/atelier_test");
  const admin = new Pool({ connectionString: process.env.TEST_ADMIN_DATABASE_URL });
  t.after(async () => { await admin.end(); await getPool().end(); });
  const unique = randomUUID();
  const input = FitzArtworkImportRequestSchema.parse({
    sourceKey: `fitzwilliam:test-${unique}`, title: "Au Café", medium: "Oil on canvas",
    imageUrl: "/img/met-import/fitz-2387.jpg", widthCm: 54.6, heightCm: 65.7,
    year: 1876, price: 1500, currency: "USD", description: "Circa 1875–1877. Fitzwilliam Museum, accession 2387.",
    artist: { sourceKey: `fitzwilliam:agent-${Date.now()}`, displayName: "Edgar Degas", bio: "French painter and sculptor, 1834–1917.", nationality: "French" },
  });
  const results = await Promise.all([importCuratedArtwork(input, randomUUID()), importCuratedArtwork(input, randomUUID())]);
  assert.deepEqual(results.map((r) => r.action).sort(), ["created", "unchanged"]);
  const id = results[0].artwork.id;
  assert.equal(id, results[1].artwork.id);
  const artwork = await findPersistedArtwork(id);
  const artist = await findPersistedArtist(artwork.artistId);
  assert.equal(artwork.artist, "Edgar Degas");
  assert.equal(artist.userId, undefined);
  assert.equal(artist.bio, input.artist.bio);
  assert.equal(artwork.verificationStatus, "verified");
  assert.equal((await listImportedArtworks()).find(entry => entry.sourceKey === input.sourceKey)?.artwork.id, id);
  assert.equal(artwork.shippingMethod, "flat_rate");
  assert.equal(artwork.flatRateAmount, 0);
  assert.equal((await query("select count(*)::int n from artist_artwork.event_outbox where aggregate_id=$1 and event_type='ArtworkPublished'", [id]))[0].n, 1);
  const reservation = await reserveArtwork(id, randomUUID(), randomUUID());
  assert.ok(reservation);
  assert.equal((await importCuratedArtwork({ ...input, description: "Updated museum notes." }, randomUUID())).action, "updated");
  assert.equal((await findPersistedArtwork(id)).availability, "reserved");
  await releaseReservation(reservation.id, randomUUID());
  const purchase = await reserveArtwork(id, randomUUID(), randomUUID());
  assert.equal(await commitReservation(purchase.id, randomUUID()), true);
  await importCuratedArtwork(input, randomUUID());
  assert.equal((await findPersistedArtwork(id)).availability, "sold");
  assert.equal(await reserveArtwork(id, randomUUID(), randomUUID()), null);
  assert.equal((await listImportedArtworks()).find(entry => entry.sourceKey === input.sourceKey)?.artwork.availability, "sold");
  await admin.query("update artist_artwork.artworks set verification_status='rejected' where id=$1", [id]);
  assert.equal((await listImportedArtworks()).some(entry => entry.sourceKey === input.sourceKey), false);
  // A rejected write must roll back its newly created historical artist too.
  const badArtistKey = `fitzwilliam:agent-${Date.now() + 1}`;
  await assert.rejects(importCuratedArtwork({ ...input, sourceKey: `fitzwilliam:bad-${unique}`, price: -1, artist: { ...input.artist, sourceKey: badArtistKey } }, randomUUID()));
  assert.equal((await query("select count(*)::int n from artist_artwork.artist_profiles where source_key=$1", [badArtistKey]))[0].n, 0);
  await assert.rejects(admin.query("update artist_artwork.artist_profiles set user_id=$1 where id=$2", [randomUUID(), artist.id]));
  for (const source of ["hallwyl", "sbhs"]) {
    const record = PremadeArtworkImportRequestSchema.parse({ ...input, sourceKey: `${source}:slot-0`, imageUrl: `/img/met-import/${source}-slot-0.jpg`, artist: { ...input.artist, sourceKey: `${source}:artist-test-${unique}` } });
    const created = await importCuratedArtwork(record, randomUUID());
    assert.equal(created.action, "created");
    const repeated = await importCuratedArtwork(record, randomUUID());
    assert.equal(repeated.action, "unchanged");
    assert.equal(repeated.artwork.id, created.artwork.id);
    assert.equal((await listImportedArtworks(["fitzwilliam", "hallwyl", "sbhs"])).find(entry => entry.sourceKey === record.sourceKey)?.artwork.id, created.artwork.id);
    assert.equal((await listImportedArtworks()).some(entry => entry.sourceKey === record.sourceKey), false);
    const held = await reserveArtwork(created.artwork.id, randomUUID(), randomUUID());
    assert.ok(held);
    assert.equal(await commitReservation(held.id, randomUUID()), true);
    await importCuratedArtwork({ ...record, description: "Updated narrative." }, randomUUID());
    assert.equal((await findPersistedArtwork(created.artwork.id)).availability, "sold");
    assert.equal((await findPersistedArtist(created.artwork.artistId)).userId, undefined);
  }
});
