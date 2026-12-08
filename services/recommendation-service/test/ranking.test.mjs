import assert from "node:assert/strict";
import test from "node:test";
import { rankRecommendations } from "../src/domain/ranking-rules.ts";

const artwork = (id, extra = {}) => ({ id, artistId: "artist", style: ["abstract"], dominantColors: [], availability: "available", verificationStatus: "verified", ...extra });
test("curated recommendations exclude unavailable and unverified artworks", () => {
  const result = rankRecommendations({ artworks: [artwork("sold", { availability: "sold" }), artwork("pending", { verificationStatus: "pending" }), artwork("public")], savedArtworkIds: new Set(), followedArtistIds: new Set() });
  assert.deepEqual(result.items.map((a) => a.id), ["public"]);
  assert.equal(result.reason, "curated");
});
test("personalization ranks followed artists and excludes saved and sold works", () => {
  const artworks = [artwork("saved"), artwork("tag"), artwork("followed", { artistId: "followed" }), artwork("sold", { availability: "sold" })];
  const before = structuredClone(artworks);
  const result = rankRecommendations({ artworks, savedArtworkIds: new Set(["saved"]), followedArtistIds: new Set(["followed"]) }, 2);
  assert.deepEqual(result.items.map((a) => a.id), ["followed", "tag"]);
  assert.deepEqual(artworks, before);
});

test("a look-alike outranks a work that only shares a colour", () => {
  const artworks = [artwork("saved", { dominantColors: ["blue"] }), artwork("colour", { style: [], dominantColors: ["blue"] }), artwork("alike", { style: [] })];
  const result = rankRecommendations({ artworks, savedArtworkIds: new Set(["saved"]), followedArtistIds: new Set(), visualAffinity: new Map([["alike", 1], ["colour", 0]]) });
  assert.deepEqual(result.items.map((a) => a.id), ["alike", "colour"]);
});
