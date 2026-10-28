import assert from "node:assert/strict";
import test from "node:test";
import { buildExploreStatus } from "../src/application/explore.ts";

const ref = (artworkId, slug, updatedAtMs) => ({ artworkId, slug, title: `T-${slug}`, updatedAtMs });

test("returns one item per id in input order", () => {
  const out = buildExploreStatus(["b", "a"], [ref("a", "x", 1)]);
  assert.deepEqual(out, [
    { artworkId: "b", exhibition: null, exhibitions: [] },
    { artworkId: "a", exhibition: { slug: "x", title: "T-x" }, exhibitions: [{ slug: "x", title: "T-x" }] },
  ]);
});

test("null exhibition when no refs", () => {
  const [s] = buildExploreStatus(["a"], []);
  assert.deepEqual(s, { artworkId: "a", exhibition: null, exhibitions: [] });
});

test("picks the greatest updatedAtMs", () => {
  const [s] = buildExploreStatus(["a"], [ref("a", "old", 1), ref("a", "new", 9), ref("a", "mid", 5)]);
  assert.deepEqual(s.exhibition, { slug: "new", title: "T-new" });
});

test("breaks an updatedAtMs tie by slug ascending", () => {
  const [s] = buildExploreStatus(["a"], [ref("a", "zeta", 5), ref("a", "alpha", 5)]);
  assert.deepEqual(s.exhibition, { slug: "alpha", title: "T-alpha" });
});

test("ignores refs of other artworks", () => {
  const [s] = buildExploreStatus(["a"], [ref("b", "other", 99)]);
  assert.equal(s.exhibition, null);
});

test("resolves several artworks in one batch independently", () => {
  const out = buildExploreStatus(["a", "b", "c"], [ref("a", "a1", 1), ref("b", "b1", 2), ref("b", "b2", 7)]);
  assert.deepEqual(out.map((s) => s.exhibition?.slug ?? null), ["a1", "b2", null]);
});


test("returns every containing exhibition once in newest-first order", () => {
  const [status] = buildExploreStatus(["a"], [ref("a", "old", 1), ref("a", "new", 9), ref("a", "old", 1), ref("b", "other", 99)]);
  assert.deepEqual(status.exhibitions, [{ slug: "new", title: "T-new" }, { slug: "old", title: "T-old" }]);
});

import { getPool } from "@atelier/persistence";
import { findFeaturedArtworkIds, findPublishedExhibitionsFor } from "../src/infrastructure/explore-repository.ts";

test("a private group room is left out of Explore, so a suspended host's room cannot be reached through an artwork page", async (t) => {
  process.env.DATABASE_URL = "postgres://unit:unit@localhost/unit";
  const queries = [];
  t.mock.method(getPool(), "query", async (sql) => { queries.push(sql); return { rows: [] }; });
  await findPublishedExhibitionsFor(["00000000-0000-4000-8000-000000000001"]);
  await findFeaturedArtworkIds();
  assert.equal(queries.length, 2);
  for (const sql of queries) assert.match(sql, /e\.exhibition_type <> 'private'/);
});
