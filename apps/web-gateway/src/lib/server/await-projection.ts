type Clock = { now?: () => number; sleep?: (ms: number) => Promise<void> };

/**
 * A review is stored first and reaches the artist/artwork read model through an event a second or two later. Without
 * waiting, the admin's list is refetched while it still says "pending" and looks as if nothing happened. This polls
 * `read` until `done(value)` holds, for at most `timeoutMs`; a read that fails counts as "not yet". Returns whether it
 * caught up - false just means "answer anyway", the decision is already stored.
 */
export async function awaitProjection<T>(
  read: () => Promise<T>,
  done: (value: T) => boolean,
  options: Clock & { timeoutMs?: number; stepMs?: number } = {},
): Promise<boolean> {
  const sleep = options.sleep ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
  const stepMs = options.stepMs ?? 250;
  const timeoutMs = options.timeoutMs ?? 6000;
  let waited = 0;
  for (;;) {
    try {
      if (done(await read())) return true;
    } catch {
      /* not yet */
    }
    if (waited >= timeoutMs) return false;
    await sleep(stepMs);
    waited += stepMs;
  }
}
