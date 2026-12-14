import assert from "node:assert/strict";
import test from "node:test";
import { buildArtistArtworkWhere } from "../src/infrastructure/catalog-repository.ts";

const artist = "11111111-1111-4111-8111-111111111111";

test("an artist's listing is always scoped to that artist", () => {
  const { where, params } = buildArtistArtworkWhere(artist, {});
  assert.equal(where, "a.artist_id = $1::uuid");
  assert.deepEqual(params, [artist]);
});

test("a status filter narrows by verification status with a bound parameter", () => {
  const { where, params } = buildArtistArtworkWhere(artist, { status: "rejected" });
  assert.equal(where, "a.artist_id = $1::uuid and a.verification_status = $2");
  assert.deepEqual(params, [artist, "rejected"]);
});

test("search and status combine with consecutive placeholders and the artist scope stays first", () => {
  const { where, params } = buildArtistArtworkWhere(artist, { q: " blue ", status: "pending" });
  assert.equal(where, "a.artist_id = $1::uuid and a.title ilike $2 and a.verification_status = $3");
  assert.deepEqual(params, [artist, "%blue%", "pending"]);
});

const placed = ["22222222-2222-4222-8222-222222222222", "33333333-3333-4333-8333-333333333333"];

test("placement in keeps only the exhibited works, out drops them, both with the artist scope first", () => {
  const inside = buildArtistArtworkWhere(artist, { placement: "in", placedIds: placed });
  assert.equal(inside.where, "a.artist_id = $1::uuid and (a.id = any($2::uuid[]))");
  assert.deepEqual(inside.params, [artist, placed]);
  const outside = buildArtistArtworkWhere(artist, { placement: "out", placedIds: placed });
  assert.equal(outside.where, "a.artist_id = $1::uuid and not (a.id = any($2::uuid[]))");
});

test("placement combines with search and status, and an empty exhibited list means in = nothing, out = everything", () => {
  const { where, params } = buildArtistArtworkWhere(artist, { q: "blue", status: "verified", placement: "out" });
  assert.equal(where, "a.artist_id = $1::uuid and a.title ilike $2 and a.verification_status = $3 and not (a.id = any($4::uuid[]))");
  assert.deepEqual(params, [artist, "%blue%", "verified", []]);
});

test("no placement means no id condition at all", () => {
  assert.equal(buildArtistArtworkWhere(artist, { placedIds: placed }).where, "a.artist_id = $1::uuid");
});

test("AI made keeps AI-labelled and AI-assisted works", () => {
  const { where, params } = buildArtistArtworkWhere(artist, { ai: "yes" });
  assert.match(where, /and \(\(ai_detection_status.*or a\.creation_method = 'ai_assisted'\)$/);
  assert.equal(params.length, 1);
});
