import assert from "node:assert/strict";
import test from "node:test";
import {
  ARTIST_ARTWORK_DEFAULT_PAGE_SIZE,
  ARTIST_ARTWORK_MAX_PAGE_SIZE,
  ARTIST_ARTWORK_ORDER_BY,
  buildArtistArtworkPagination,
  normalizeArtistArtworkPagination,
} from "../src/pagination.ts";

test("pagination has stable ordering and deterministic page boundaries", () => {
  assert.match(ARTIST_ARTWORK_ORDER_BY, /created_at desc/);
  assert.match(ARTIST_ARTWORK_ORDER_BY, /id desc/);
  assert.deepEqual(buildArtistArtworkPagination(1, 24, 49), {
    page: 1,
    limit: 24,
    total: 49,
    totalPages: 3,
    hasPreviousPage: false,
    hasNextPage: true,
  });
  assert.deepEqual(buildArtistArtworkPagination(3, 24, 49), {
    page: 3,
    limit: 24,
    total: 49,
    totalPages: 3,
    hasPreviousPage: true,
    hasNextPage: false,
  });
  assert.equal(buildArtistArtworkPagination(99, 24, 49).page, 3);
});

test("pagination preserves totals for empty datasets and caps direct callers", () => {
  assert.deepEqual(buildArtistArtworkPagination(1, 24, 0), {
    page: 1,
    limit: 24,
    total: 0,
    totalPages: 1,
    hasPreviousPage: false,
    hasNextPage: false,
  });
  assert.deepEqual(normalizeArtistArtworkPagination({}), null);
  assert.deepEqual(normalizeArtistArtworkPagination({ page: 2 }), { page: 2, limit: ARTIST_ARTWORK_DEFAULT_PAGE_SIZE });
  assert.deepEqual(normalizeArtistArtworkPagination({ page: 0, limit: 100 }), { page: 1, limit: ARTIST_ARTWORK_MAX_PAGE_SIZE });
});
