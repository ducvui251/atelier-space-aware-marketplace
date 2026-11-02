import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { MAX_BUCKETS, bucketCount, clientKey, rateLimit, resetRateLimits } from "./rate-limit";

beforeEach(() => {
  resetRateLimits();
  vi.useFakeTimers();
});
afterEach(() => vi.useRealTimers());

it("lets a key through up to its limit within a window, then refuses with a retry time", () => {
  for (let i = 0; i < 3; i++) expect(rateLimit("k", 3, 60_000).ok).toBe(true);
  const refused = rateLimit("k", 3, 60_000);
  expect(refused.ok).toBe(false);
  expect(refused.retryAfterSeconds).toBeGreaterThan(0);
});

it("opens a fresh window once the old one has passed", () => {
  for (let i = 0; i < 4; i++) rateLimit("k", 3, 1000);
  vi.advanceTimersByTime(1001);
  expect(rateLimit("k", 3, 1000).ok).toBe(true);
});

it("never holds more than MAX_BUCKETS keys, so distinct attacker-chosen keys cannot grow memory without bound", () => {
  for (let i = 0; i < MAX_BUCKETS + 500; i++) rateLimit(`flood:${i}`, 5, 60_000);
  expect(bucketCount()).toBeLessThanOrEqual(MAX_BUCKETS);
});

it("sweeps expired windows before dropping a live one when it is full", () => {
  for (let i = 0; i < MAX_BUCKETS; i++) rateLimit(`old:${i}`, 5, 1000);
  for (let i = 0; i < 5; i++) rateLimit("live", 5, 10 * 60_000); // "live" has used its whole allowance
  vi.advanceTimersByTime(2000); // every "old" window is over, "live" is not
  rateLimit("one-more", 5, 1000); // full: this call sweeps
  expect(bucketCount()).toBeLessThan(10);
  expect(rateLimit("live", 5, 10 * 60_000).ok).toBe(false); // its count survived the sweep
});

const req = (headers: Record<string, string>) => new Request("http://localhost/api/x", { headers });

it("keys on the address the proxy vouches for, not on what the client wrote at the front of X-Forwarded-For", () => {
  expect(clientKey(req({ "x-forwarded-for": "1.2.3.4, 203.0.113.9" }), "login")).toBe("login:203.0.113.9");
  expect(clientKey(req({ "x-forwarded-for": "9.9.9.9, 203.0.113.9" }), "login")).toBe("login:203.0.113.9"); // a rotated front entry changes nothing
});

it("prefers Cloudflare's own header when it is present", () => {
  expect(clientKey(req({ "cf-connecting-ip": "198.51.100.7", "x-forwarded-for": "1.2.3.4, 203.0.113.9" }), "signup")).toBe("signup:198.51.100.7");
});

it("falls back to a shared 'unknown' key with no header, and bounds the length of what a header can add", () => {
  expect(clientKey(req({}), "login")).toBe("login:unknown");
  expect(clientKey(req({ "x-forwarded-for": "a".repeat(5000) }), "login").length).toBeLessThanOrEqual(80);
});
