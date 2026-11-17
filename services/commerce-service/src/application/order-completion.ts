import { autoCompleteCutoff } from "../domain/order-completion.ts";

export interface CompletionSweepDeps {
  /** Completes every shipped order whose shipped_at is at or before `cutoff` (and has no return waiting); returns their ids. */
  complete: (cutoff: Date, correlationId: string) => Promise<string[]>;
}

/**
 * A shipped order the buyer never confirms completes by itself `hours` after it shipped. Run on a timer; each run is
 * idempotent, so overlapping replicas are harmless.
 */
export async function sweepShippedOrders(deps: CompletionSweepDeps, hours: number, now: Date, correlationId: string): Promise<{ completed: number }> {
  const ids = await deps.complete(autoCompleteCutoff(now, hours), correlationId);
  return { completed: ids.length };
}
