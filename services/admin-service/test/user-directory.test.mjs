import assert from "node:assert/strict";
import test from "node:test";
import { mergeArtistRows } from "../src/infrastructure/user-directory.ts";

const uid = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const artist = (n, extra = {}) => ({ id: `artist-${n}`, userId: uid(n), displayName: `Artist ${n}`, verificationStatus: "verified", imageUrl: "", ...extra });
const account = (n, extra = {}) => ({ id: uid(n), authUserId: uid(n + 1000), fullName: `Artist ${n}`, email: `artist${n}@example.org`, role: "artist", createdAt: `2026-09-${String(10 + (n % 15)).padStart(2, "0")}T00:00:00Z`, ...extra });
const query = (extra = {}) => ({ role: "artist", page: 1, limit: 25, ...extra });

test("a suspended artist shows as suspended whatever the verification status, and filters follow it", () => {
  const artists = [artist(1), artist(2)];
  const accounts = [account(1, { suspendedAt: "2026-10-01T00:00:00Z", suspensionReason: "fraud" }), account(2)];
  const all = mergeArtistRows(artists, accounts, {}, query());
  assert.deepEqual(all.items.map((r) => [r.artistId, r.status]).sort(), [["artist-1", "suspended"], ["artist-2", "verified"]]);
  assert.deepEqual(mergeArtistRows(artists, accounts, {}, query({ status: "verified" })).items.map((r) => r.artistId), ["artist-2"]);
  assert.deepEqual(mergeArtistRows(artists, accounts, {}, query({ status: "suspended" })).items.map((r) => r.artistId), ["artist-1"]);
  assert.deepEqual(mergeArtistRows(artists, accounts, {}, query({ status: "active" })).items.map((r) => r.artistId), ["artist-2"]);
});

test("search matches the account email and the display name; a missing count is 0", () => {
  const artists = [artist(1), artist(2, { displayName: "Maria Wood" })];
  const accounts = [account(1), account(2)];
  const byEmail = mergeArtistRows(artists, accounts, { "artist-1": 7 }, query({ q: "ARTIST1@" }));
  assert.deepEqual(byEmail.items.map((r) => [r.artistId, r.artworkCount]), [["artist-1", 7]]);
  assert.deepEqual(mergeArtistRows(artists, accounts, {}, query({ q: "maria" })).items.map((r) => [r.artistId, r.artworkCount]), [["artist-2", 0]]);
  assert.equal(mergeArtistRows(artists, accounts, {}, query({ q: "%" })).total, 0); // a literal %, not a wildcard
});

test("registration range, newest first, and paging", () => {
  const artists = Array.from({ length: 30 }, (_, i) => artist(i + 1));
  const accounts = Array.from({ length: 30 }, (_, i) => account(i + 1, { createdAt: `2026-09-${String(1 + i).padStart(2, "0")}T12:00:00Z` }));
  const p1 = mergeArtistRows(artists, accounts, {}, query());
  assert.equal(p1.total, 30);
  assert.equal(p1.items.length, 25);
  assert.equal(p1.items[0].artistId, "artist-30"); // newest registration first
  assert.deepEqual(mergeArtistRows(artists, accounts, {}, query({ page: 2 })).items.length, 5);
  const ranged = mergeArtistRows(artists, accounts, {}, query({ from: "2026-09-10T00:00:00Z", to: "2026-09-12T00:00:00Z" }));
  assert.deepEqual(ranged.items.map((r) => r.artistId), ["artist-11", "artist-10"]); // Sep 10 and 11, `to` exclusive
});

test("an artist without a linked account cannot be addressed and is left out", () => {
  const rows = mergeArtistRows([artist(1), { ...artist(2), userId: undefined }, artist(3)], [account(1)], {}, query());
  assert.deepEqual(rows.items.map((r) => r.artistId), ["artist-1"]);
});

test("an artist who wrote to the admin during the suspension carries reportedAt into the list row", () => {
  const rows = mergeArtistRows([artist(1), artist(2)], [account(1, { suspendedAt: "2026-10-01T00:00:00Z", reportedAt: "2026-10-02T00:00:00Z" }), account(2)], {}, query()).items;
  assert.equal(rows.find((r) => r.artistId === "artist-1").reportedAt, "2026-10-02T00:00:00Z");
  assert.equal("reportedAt" in rows.find((r) => r.artistId === "artist-2"), false);
});
