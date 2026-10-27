import assert from "node:assert/strict";
import test from "node:test";
import { ARTIST_VIEWS_LIMIT, buildArtistViewsResponse } from "../src/artist-views.ts";

const artistId = "11111111-1111-4111-8111-111111111111";
const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const base = { artistId, from: "2026-09-01", to: "2026-09-30" };
const row = (n, views, minute) => ({ artworkId: id(n), views, lastViewedAt: `2026-09-20 10:${String(minute).padStart(2, "0")}:00+00` });

test("the list is capped at 20 artworks while the totals keep counting everything", () => {
  assert.equal(ARTIST_VIEWS_LIMIT, 20);
  const recent = Array.from({ length: 25 }, (_, i) => row(i + 1, 2, i));
  const out = buildArtistViewsResponse({ ...base, recent, totalViews: 400, viewedArtworks: 130 });
  assert.equal(out.items.length, 20);
  assert.equal(out.totalViews, 400); // not the sum of the 20 shown
  assert.equal(out.viewedArtworks, 130);
});

test("most recently viewed first, ties broken by artwork id", () => {
  const out = buildArtistViewsResponse({ ...base, recent: [row(1, 1, 5), row(2, 9, 30), row(4, 1, 30), row(3, 1, 30)], totalViews: 12, viewedArtworks: 4 });
  assert.deepEqual(out.items.map((i) => i.artworkId), [id(2), id(3), id(4), id(1)]);
});

test("an artist nobody viewed gets an empty list and zero totals", () => {
  const out = buildArtistViewsResponse({ ...base, recent: [], totalViews: 0, viewedArtworks: 0 });
  assert.deepEqual(out, { ...base, items: [], totalViews: 0, viewedArtworks: 0 });
});

test("the response is validated: a reversed date range is rejected", () => {
  assert.throws(() => buildArtistViewsResponse({ ...base, from: "2026-10-01", recent: [], totalViews: 0, viewedArtworks: 0 }));
});
