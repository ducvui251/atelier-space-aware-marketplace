import assert from "node:assert/strict";
import test, { beforeEach } from "node:test";
import { getFeaturedArtworkIds, resetFeaturedCache } from "../src/infrastructure/explore-featured.ts";

const A = "11111111-1111-4111-8111-111111111111";
const B = "22222222-2222-4222-8222-222222222222";

beforeEach(() => resetFeaturedCache());

const ok = (artworkIds) => async () => new Response(JSON.stringify({ artworkIds }), { status: 200 });
const counting = (impl) => {
  const fn = async (...args) => { fn.calls.push(args); return impl(...args); };
  fn.calls = [];
  return fn;
};

test("returns the ids from a 200 response", async () => {
  const ids = await getFeaturedArtworkIds({ fetch: ok([A, B]), now: () => 0 });
  assert.deepEqual([...ids].sort(), [A, B].sort());
});

test("serves the second call from the cache within 30 s and refetches after 30 s", async () => {
  let t = 1000;
  const fetch = counting(ok([A]));
  await getFeaturedArtworkIds({ fetch, now: () => t });
  t += 29_999;
  await getFeaturedArtworkIds({ fetch, now: () => t });
  assert.equal(fetch.calls.length, 1);
  t += 1;
  await getFeaturedArtworkIds({ fetch, now: () => t });
  assert.equal(fetch.calls.length, 2);
});

test("returns an empty set when fetch throws", async () => {
  const ids = await getFeaturedArtworkIds({ fetch: async () => { throw new Error("down"); }, now: () => 0 });
  assert.equal(ids.size, 0);
});

test("returns an empty set on a non-2xx response", async () => {
  const ids = await getFeaturedArtworkIds({ fetch: async () => new Response("{}", { status: 503 }), now: () => 0 });
  assert.equal(ids.size, 0);
});

test("does not cache a failure (the next call fetches again)", async () => {
  let fail = true;
  const fetch = counting(async () => { if (fail) throw new Error("down"); return ok([A])(); });
  assert.equal((await getFeaturedArtworkIds({ fetch, now: () => 0 })).size, 0);
  fail = false;
  assert.deepEqual([...(await getFeaturedArtworkIds({ fetch, now: () => 1 }))], [A]);
  assert.equal(fetch.calls.length, 2);
});

test("sends the service token header when ATELIER_INTERNAL_SERVICE_TOKEN is set", async () => {
  const prev = process.env.ATELIER_INTERNAL_SERVICE_TOKEN;
  try {
    process.env.ATELIER_INTERNAL_SERVICE_TOKEN = "test-token";
    const fetch = counting(ok([]));
    await getFeaturedArtworkIds({ fetch, now: () => 0 });
    assert.equal(fetch.calls[0][1].headers["x-service-token"], "test-token");
    resetFeaturedCache();
    delete process.env.ATELIER_INTERNAL_SERVICE_TOKEN;
    const bare = counting(ok([]));
    await getFeaturedArtworkIds({ fetch: bare, now: () => 0 });
    assert.equal(bare.calls[0][1].headers["x-service-token"], undefined);
  } finally {
    if (prev === undefined) delete process.env.ATELIER_INTERNAL_SERVICE_TOKEN; else process.env.ATELIER_INTERNAL_SERVICE_TOKEN = prev;
  }
});

test("a 200 body without artworkIds is a failure: empty set and not cached (next call fetches again)", async () => {
  const fetch = counting(async () => new Response("{}", { status: 200 }));
  assert.equal((await getFeaturedArtworkIds({ fetch, now: () => 0 })).size, 0);
  assert.equal((await getFeaturedArtworkIds({ fetch, now: () => 1 })).size, 0);
  assert.equal(fetch.calls.length, 2);
});
