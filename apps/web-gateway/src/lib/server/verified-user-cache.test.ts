import { beforeEach, describe, expect, it, vi } from "vitest";
import { VERIFIED_USER_TTL_MS, cachedVerification, resetVerifiedUserCache, tokenExpiryMs } from "./verified-user-cache";

const NOW = 1_700_000_000_000;
const jwt = (expSeconds: number) => `h.${Buffer.from(JSON.stringify({ exp: expSeconds })).toString("base64url")}.s`;
const good = { error: null, data: { user: { id: "u1" } } };
const longLived = jwt(NOW / 1000 + 3600);

beforeEach(() => resetVerifiedUserCache());

describe("cachedVerification", () => {
  it("asks once for the same token inside the window", async () => {
    const lookup = vi.fn().mockResolvedValue(good);
    expect(await cachedVerification(longLived, lookup, NOW)).toBe(good);
    expect(await cachedVerification(longLived, lookup, NOW + VERIFIED_USER_TTL_MS - 1)).toBe(good);
    expect(lookup).toHaveBeenCalledTimes(1);
  });

  it("asks again once the window has passed", async () => {
    const lookup = vi.fn().mockResolvedValue(good);
    await cachedVerification(longLived, lookup, NOW);
    await cachedVerification(longLived, lookup, NOW + VERIFIED_USER_TTL_MS);
    expect(lookup).toHaveBeenCalledTimes(2);
  });

  it("shares one lookup between calls that arrive while it is in flight (a page load fires several API calls)", async () => {
    const lookup = vi.fn().mockResolvedValue(good);
    await Promise.all([cachedVerification(longLived, lookup, NOW), cachedVerification(longLived, lookup, NOW), cachedVerification(longLived, lookup, NOW)]);
    expect(lookup).toHaveBeenCalledTimes(1);
  });

  it("keeps different tokens apart", async () => {
    const lookup = vi.fn().mockResolvedValue(good);
    await cachedVerification(longLived, lookup, NOW);
    await cachedVerification(jwt(NOW / 1000 + 7200), lookup, NOW);
    expect(lookup).toHaveBeenCalledTimes(2);
  });

  it("never keeps a bad answer or a failure: the next call asks again", async () => {
    const lookup = vi.fn()
      .mockResolvedValueOnce({ error: new Error("invalid"), data: { user: null } })
      .mockRejectedValueOnce(new Error("network"))
      .mockResolvedValue(good);
    await cachedVerification(longLived, lookup, NOW);
    await cachedVerification(longLived, lookup, NOW).catch(() => undefined);
    expect(await cachedVerification(longLived, lookup, NOW)).toBe(good);
    expect(lookup).toHaveBeenCalledTimes(3);
  });

  it("never serves an answer past the token's own expiry, nor keeps a token whose expiry it cannot read", async () => {
    const lookup = vi.fn().mockResolvedValue(good);
    const shortLived = jwt(NOW / 1000 + 5);
    await cachedVerification(shortLived, lookup, NOW);
    await cachedVerification(shortLived, lookup, NOW + 6000);
    expect(lookup).toHaveBeenCalledTimes(2);
    const opaque = vi.fn().mockResolvedValue(good);
    await cachedVerification("not-a-jwt", opaque, NOW);
    await cachedVerification("not-a-jwt", opaque, NOW);
    expect(opaque).toHaveBeenCalledTimes(2);
  });
});

describe("tokenExpiryMs", () => {
  it("reads exp in milliseconds, null when absent or unreadable", () => {
    expect(tokenExpiryMs(jwt(1_700_003_600))).toBe(1_700_003_600_000);
    expect(tokenExpiryMs("garbage")).toBeNull();
    expect(tokenExpiryMs(`h.${Buffer.from("{}").toString("base64url")}.s`)).toBeNull();
  });
});
