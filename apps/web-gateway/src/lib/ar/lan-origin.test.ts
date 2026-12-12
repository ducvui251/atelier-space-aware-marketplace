import { afterEach, describe, expect, it, vi } from "vitest";
import { resolvePhoneReachableOrigin } from "./lan-origin";

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("resolvePhoneReachableOrigin", () => {
  it("returns null when AR_PHONE_ORIGIN is not set", () => {
    vi.stubEnv("AR_PHONE_ORIGIN", undefined);
    expect(resolvePhoneReachableOrigin()).toBeNull();
  });

  it.each(["", "   ", "\t\n"])("returns null when AR_PHONE_ORIGIN is empty or whitespace (%j)", (value) => {
    vi.stubEnv("AR_PHONE_ORIGIN", value);
    expect(resolvePhoneReachableOrigin()).toBeNull();
  });

  it.each(["http://localhost:3000", "http://localhost", "https://localhost:3000/","http://127.0.0.1:3000", "http://127.0.0.1"])(
    "returns null for an origin only the machine itself can reach (%s)",
    (value) => {
      vi.stubEnv("AR_PHONE_ORIGIN", value);
      expect(resolvePhoneReachableOrigin()).toBeNull();
    },
  );

  it("returns a LAN origin unchanged", () => {
    vi.stubEnv("AR_PHONE_ORIGIN", "http://192.168.0.104:3000");
    expect(resolvePhoneReachableOrigin()).toBe("http://192.168.0.104:3000");
  });

  it("drops one trailing slash and surrounding whitespace", () => {
    vi.stubEnv("AR_PHONE_ORIGIN", "  https://example-tunnel.trycloudflare.com/  ");
    expect(resolvePhoneReachableOrigin()).toBe("https://example-tunnel.trycloudflare.com");
  });

  it("drops only a single trailing slash", () => {
    vi.stubEnv("AR_PHONE_ORIGIN", "http://10.0.0.5:3000//");
    expect(resolvePhoneReachableOrigin()).toBe("http://10.0.0.5:3000/");
  });
});
