import assert from "node:assert/strict";
import test from "node:test";
import { InternalServiceError } from "@atelier/config/service-client";
import { syncArtistSuspension } from "../src/infrastructure/user-directory.ts";

const userId = "00000000-0000-4000-8000-000000000001";

test("tells the artist service whether the account is suspended", async () => {
  const calls = [];
  const result = await syncArtistSuspension(userId, true, async (service, path, options) => { calls.push([service, path, options.method, options.body]); return {}; });
  assert.equal(result, "ok");
  assert.deepEqual(calls, [["artist-artwork", `/v1/artist-artwork/artists/by-user/${userId}/suspension`, "PATCH", { suspended: true }]]);
});

test("an account without an artist profile (a customer) is simply not applicable", async () => {
  const result = await syncArtistSuspension(userId, true, async () => { throw new InternalServiceError("none", "artist-artwork", 404, "c1"); });
  assert.equal(result, "no-profile");
});

test("retries once, then reports failure instead of throwing (the lock itself already happened)", async () => {
  let attempts = 0;
  const flaky = await syncArtistSuspension(userId, false, async () => { attempts += 1; if (attempts === 1) throw new Error("busy"); return {}; });
  assert.equal(flaky, "ok");
  assert.equal(attempts, 2);
  attempts = 0;
  const broken = await syncArtistSuspension(userId, false, async () => { attempts += 1; throw new Error("down"); });
  assert.equal(broken, "failed");
  assert.equal(attempts, 2);
});
