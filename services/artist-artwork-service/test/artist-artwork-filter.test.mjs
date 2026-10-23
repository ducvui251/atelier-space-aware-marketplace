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
