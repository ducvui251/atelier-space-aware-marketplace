/**
 * Keeps one loaded value for `ttlMs` so a burst of requests shares a single database read.
 * Callers that arrive while it loads wait on the same load; a failed load is not kept; `invalidate()` drops it
 * (called after every write) so the next read sees the change. The TTL is the safety net for writes made by another instance.
 */
export function cachedLoader<T>(load: () => Promise<T>, ttlMs: number, now: () => number = Date.now) {
  let entry: { at: number; value: Promise<T> } | undefined;
  return {
    get(): Promise<T> {
      if (entry && now() - entry.at < ttlMs) return entry.value;
      const value = load();
      const mine = { at: now(), value };
      entry = mine;
      value.catch(() => { if (entry === mine) entry = undefined; });
      return value;
    },
    invalidate(): void {
      entry = undefined;
    },
  };
}
