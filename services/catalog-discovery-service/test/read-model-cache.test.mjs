import assert from "node:assert/strict";
import test from "node:test";
import { cachedLoader } from "../src/infrastructure/read-model-cache.ts";

function setup(ttl = 1000) {
  let clock = 0;
  let loads = 0;
  const cache = cachedLoader(async () => ++loads, ttl, () => clock);
  return { cache, loads: () => loads, tick: (ms) => { clock += ms; } };
}

test("a second read inside the TTL reuses the first load", async () => {
  const { cache, loads } = setup();
  assert.equal(await cache.get(), 1);
  assert.equal(await cache.get(), 1);
  assert.equal(loads(), 1);
});

test("reads again once the TTL has passed", async () => {
  const { cache, loads, tick } = setup();
  await cache.get();
  tick(1000);
  assert.equal(await cache.get(), 2);
  assert.equal(loads(), 2);
});

test("a write (invalidate) makes the next read load fresh data", async () => {
  const { cache } = setup();
  await cache.get();
  cache.invalidate();
  assert.equal(await cache.get(), 2);
});

test("callers that arrive while it loads share that one load", async () => {
  const { cache, loads } = setup();
  const values = await Promise.all([cache.get(), cache.get(), cache.get()]);
  assert.deepEqual(values, [1, 1, 1]);
  assert.equal(loads(), 1);
});

test("a failed load is not kept, so the next read tries again", async () => {
  let calls = 0;
  const cache = cachedLoader(async () => { if (++calls === 1) throw new Error("db down"); return "ok"; }, 1000, () => 0);
  await assert.rejects(cache.get(), /db down/);
  assert.equal(await cache.get(), "ok");
});
