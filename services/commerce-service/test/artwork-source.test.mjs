import assert from "node:assert/strict";
import test from "node:test";
import { randomUUID } from "node:crypto";
import { MAX_IDS_PER_REQUEST, artworkLookupPaths } from "../src/application/artwork-source.ts";

const PREFIX = "/v1/artist-artwork/artworks?status=all&pricing=effective&ids=";
const uuids = (n) => Array.from({ length: n }, () => randomUUID());
const idsOf = (path) => path.slice(PREFIX.length).split(",");

test("no ids means no request", () => {
  assert.deepEqual(artworkLookupPaths([]), []);
  assert.deepEqual(artworkLookupPaths(["", ""]), []);
});

test("a small cart is one request holding every id", () => {
  const ids = uuids(2);
  const paths = artworkLookupPaths(ids);
  assert.equal(paths.length, 1);
  assert.deepEqual(idsOf(paths[0]), ids);
});

test("more than 100 ids are chunked 100/100/50", () => {
  assert.equal(MAX_IDS_PER_REQUEST, 100);
  const ids = uuids(250);
  const paths = artworkLookupPaths(ids);
  assert.deepEqual(paths.map((p) => idsOf(p).length), [100, 100, 50]);
  assert.deepEqual(paths.flatMap(idsOf), ids);
});

test("duplicates and empty strings are dropped; every path uses the by-ids prefix and stays short", () => {
  const [a, b] = uuids(2);
  const paths = artworkLookupPaths([a, "", b, a]);
  assert.deepEqual(idsOf(paths[0]), [a, b]);
  for (const path of artworkLookupPaths(uuids(100))) {
    assert.ok(path.startsWith(PREFIX));
    assert.ok(path.length <= 6000, `path too long: ${path.length}`);
  }
});
