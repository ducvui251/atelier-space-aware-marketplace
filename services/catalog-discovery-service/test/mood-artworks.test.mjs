import assert from "node:assert/strict";
import test, { beforeEach } from "node:test";
import { getMoodArtworkIds, resetMoodCache } from "../src/infrastructure/mood-artworks.ts";
import { keepMoodOrder } from "../src/domain/mood-order.ts";

beforeEach(() => resetMoodCache());

const ok = (artworkIds) => async () => new Response(JSON.stringify({ artworkIds }), { status: 200 });

test("asks recommendation for a mood's works and caches them for 5 minutes", async () => {
  let calls = 0;
  const fetch = async (url) => { calls += 1; assert.match(String(url), /mood-artworks\?mood=calm$/); return ok(["b", "a"])(); };
  let t = 0;
  assert.deepEqual(await getMoodArtworkIds("Calm", { fetch, now: () => t }), ["b", "a"]);
  t = 60_000;
  await getMoodArtworkIds("calm", { fetch, now: () => t });
  assert.equal(calls, 1);
  t = 6 * 60_000;
  await getMoodArtworkIds("calm", { fetch, now: () => t });
  assert.equal(calls, 2);
});

test("a name that is not a mood is ignored, an outage answers no works", async () => {
  assert.equal(await getMoodArtworkIds("cosy", { fetch: ok(["x"]) }), undefined);
  assert.deepEqual(await getMoodArtworkIds("calm", { fetch: async () => new Response("", { status: 503 }) }), []);
  assert.deepEqual(await getMoodArtworkIds("calm", { fetch: async () => { throw new Error("down"); } }), []);
});

test("keeps only the mood's works, in its order", () => {
  const works = ["a", "b", "c"].map((id) => ({ id }));
  assert.deepEqual(keepMoodOrder(works, ["c", "x", "a"]).map((work) => work.id), ["c", "a"]);
});
