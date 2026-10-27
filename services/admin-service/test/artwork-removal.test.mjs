import assert from "node:assert/strict";
import test from "node:test";
import { InternalServiceError } from "@atelier/config/service-client";
import { removeArtwork } from "../src/infrastructure/artwork-removal.ts";

const id = "00000000-0000-4000-8000-000000000001";
const fail = (status) => new InternalServiceError("x", "artist-artwork", status, "c1");

/** A fake internal client: `usage` answers the commerce order check, `remove` the artist-artwork delete. */
function fake({ usage = { blocking: 0, total: 0 }, remove = async () => ({ ok: true }) } = {}) {
  const calls = [];
  const request = async (service, path, options = {}) => {
    calls.push([service, options.method ?? "GET", path]);
    if (service === "commerce") return usage;
    return remove();
  };
  return { request, calls };
}

test("an artwork nobody ordered is deleted", async () => {
  const { request, calls } = fake();
  assert.deepEqual(await removeArtwork(id, request), { ok: true });
  assert.deepEqual(calls.map((c) => c[1]), ["GET", "DELETE"]);
});

test("an artwork with live or paid orders is refused and nothing is deleted", async () => {
  const { request, calls } = fake({ usage: { blocking: 2, total: 3 } });
  assert.deepEqual(await removeArtwork(id, request), { error: "HAS_ORDERS" });
  assert.equal(calls.some((c) => c[1] === "DELETE"), false);
});

test("an active reservation (409 from the artist service) is reported, not thrown", async () => {
  const { request } = fake({ remove: async () => { throw fail(409); } });
  assert.deepEqual(await removeArtwork(id, request), { error: "RESERVED" });
});

test("a missing artwork (404) is reported as not found, also when deleted twice", async () => {
  const { request } = fake({ remove: async () => { throw fail(404); } });
  assert.deepEqual(await removeArtwork(id, request), { error: "NOT_FOUND" });
});

test("if the order check cannot be made the artwork is NOT deleted (fail closed)", async () => {
  const request = async (service) => { if (service === "commerce") throw new Error("down"); return { ok: true }; };
  await assert.rejects(() => removeArtwork(id, request));
});
