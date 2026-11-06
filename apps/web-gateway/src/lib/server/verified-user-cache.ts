import { createHash } from "node:crypto";

/**
 * Asking the hosted Supabase "is this access token still good?" costs a network round trip (150-400 ms from a laptop) and
 * one page load makes several API calls with the same token. The answer is kept for a few seconds, shared by calls that
 * arrive while it is being fetched. The price: a session signed out or revoked at Supabase is still honoured here for at
 * most TTL_MS. Suspension is not affected: that is read from our own account service on every request (see getAuthUser).
 */
export const VERIFIED_USER_TTL_MS = 15_000;
const MAX_ENTRIES = 500;

type Lookup = { error: unknown; data: { user?: { id?: string } | null } };
const entries = new Map<string, { until: number; result: Promise<Lookup> }>();

/** When the token stops being valid, from its (unverified) exp claim; null if it cannot be read. The server has verified the token before we trust this. */
export function tokenExpiryMs(token: string): number | null {
  try {
    const payload = JSON.parse(Buffer.from(token.split(".")[1] ?? "", "base64url").toString("utf8")) as { exp?: unknown };
    return typeof payload.exp === "number" ? payload.exp * 1000 : null;
  } catch {
    return null;
  }
}

/**
 * `lookup` is the real verification (supabase.auth.getUser(token)). Only a good answer is kept, never longer than the
 * token itself lives; a token whose expiry cannot be read is never kept.
 */
export function cachedVerification<T extends Lookup>(token: string, lookup: () => Promise<T>, now: number = Date.now()): Promise<T> {
  const key = createHash("sha256").update(token).digest("hex");
  const hit = entries.get(key);
  if (hit && hit.until > now) return hit.result as Promise<T>;

  const expiry = tokenExpiryMs(token);
  const result = lookup();
  const until = expiry === null ? 0 : Math.min(now + VERIFIED_USER_TTL_MS, expiry);
  if (until > now) {
    if (entries.size >= MAX_ENTRIES) entries.delete(entries.keys().next().value as string); // oldest first
    const entry = { until, result };
    entries.set(key, entry);
    // a failure or a "no such user" must not stick: the next call asks again
    const forget = () => { if (entries.get(key) === entry) entries.delete(key); };
    result.then((answer) => { if (answer.error || !answer.data.user?.id) forget(); }, forget);
  }
  return result;
}

/** Test hook. */
export function resetVerifiedUserCache() {
  entries.clear();
}
