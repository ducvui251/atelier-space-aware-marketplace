// Interim fixed-window rate limiter for sensitive public routes (login,
// signup, password change and reset). Counters live in process memory, which is acceptable here because
// rate limiting is operational hygiene, not business state — but this means
// limits are per-instance and reset on restart. MICROSERVICE_100_PLAN.md
// Phase 8 replaces this with a shared-store limiter before any
// multi-instance deployment; do not extend it to business flows.

const buckets = new Map<string, { count: number; resetAt: number }>();

/** Keys come partly from the client (an e-mail in a request body), so the map is bounded: it can never grow with the attacker. */
export const MAX_BUCKETS = 10_000;

export interface RateLimitResult {
  ok: boolean;
  retryAfterSeconds: number;
}

/** Makes room for one more key: finished windows go first; only if every window is still live is the oldest-inserted one dropped. */
function makeRoom(now: number) {
  if (buckets.size < MAX_BUCKETS) return;
  for (const [key, bucket] of buckets) if (bucket.resetAt <= now) buckets.delete(key);
  while (buckets.size >= MAX_BUCKETS) buckets.delete(buckets.keys().next().value as string);
}

export function rateLimit(key: string, limit: number, windowMs: number): RateLimitResult {
  const now = Date.now();
  const bucket = buckets.get(key);
  if (!bucket || bucket.resetAt <= now) {
    if (!bucket) makeRoom(now);
    buckets.set(key, { count: 1, resetAt: now + windowMs });
    return { ok: true, retryAfterSeconds: 0 };
  }
  bucket.count += 1;
  if (bucket.count > limit) {
    return { ok: false, retryAfterSeconds: Math.ceil((bucket.resetAt - now) / 1000) };
  }
  return { ok: true, retryAfterSeconds: 0 };
}

/**
 * The visitor's address. Behind Cloudflare it is `cf-connecting-ip`; X-Forwarded-For lists whatever the client sent first and
 * what each proxy added after it, so only the LAST entry is the proxy's own word. (The first one is attacker-controlled: rotating
 * it would hand out a fresh bucket per request.) No header at all shares one "unknown" key.
 */
export function clientKey(request: Request, scope: string): string {
  const cloudflare = request.headers.get("cf-connecting-ip")?.trim();
  const lastForwarded = request.headers.get("x-forwarded-for")?.split(",").map((part) => part.trim()).filter(Boolean).pop();
  return `${scope}:${cloudflare || lastForwarded || "unknown"}`.slice(0, 80);
}

/** Test hooks. */
export function bucketCount() {
  return buckets.size;
}
export function resetRateLimits() {
  buckets.clear();
}
