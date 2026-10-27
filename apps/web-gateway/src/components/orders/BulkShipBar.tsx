"use client";

import * as React from "react";
import { Button } from "@/components/ui/button";

export type BulkShipState = {
  /** Which button was pressed and is waiting for a yes. */
  confirming: "selected" | "all" | null;
  progress: { done: number; total: number } | null;
  result: { shipped: number; failed: { id: string; message: string }[] } | null;
};

const orders = (n: number) => `${n} order${n === 1 ? "" : "s"}`;

/** The To ship tab's bulk bar: choose a few orders or all of them, confirm, and watch them ship one by one. Hook-free for tests. */
export function BulkShipBarView({ selected, total, allOnPageSelected, state, onTogglePage, onAsk, onCancel, onConfirm }: {
  selected: number;
  total: number;
  allOnPageSelected: boolean;
  state: BulkShipState;
  onTogglePage: () => void;
  onAsk: (which: "selected" | "all") => void;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const busy = state.progress !== null;
  const count = state.confirming === "all" ? total : selected;
  return (
    <div className="mb-4 rounded-lg border border-border bg-muted/30 px-4 py-3">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <label className="flex items-center gap-2 text-body-sm text-foreground">
          <input type="checkbox" checked={allOnPageSelected} disabled={busy} onChange={onTogglePage} className="size-4" aria-label="Select all orders on this page" />
          Select this page
        </label>
        <span className="text-body-sm text-muted-foreground">{selected} selected</span>
        <div className="ml-auto flex flex-wrap gap-2">
          <Button size="sm" variant="outline" disabled={busy || selected === 0} onClick={() => onAsk("selected")}>
            Mark selected as shipped{selected > 0 ? ` (${selected})` : ""}
          </Button>
          <Button size="sm" disabled={busy || total === 0} onClick={() => onAsk("all")}>
            Mark all as shipped ({total})
          </Button>
        </div>
      </div>

      {state.confirming && !busy ? (
        <div className="mt-3 rounded-md border border-border bg-surface px-3 py-3">
          <p className="text-body-sm text-foreground">
            {state.confirming === "all" ? `Mark all ${orders(count)} as shipped?` : `Mark ${orders(count)} as shipped?`} Each order gets a tracking id and becomes completed.
          </p>
          <div className="mt-2 flex gap-2">
            <Button size="sm" onClick={onConfirm}>Yes, mark as shipped</Button>
            <Button size="sm" variant="ghost" onClick={onCancel}>Cancel</Button>
          </div>
        </div>
      ) : null}

      {busy ? <p role="status" className="mt-3 text-body-sm text-foreground">Shipping {state.progress!.done} of {state.progress!.total}…</p> : null}

      {state.result && !busy ? (
        <div role="status" className="mt-3 text-body-sm">
          {state.result.failed.length === 0 ? (
            <p className="text-foreground">{orders(state.result.shipped)} shipped.</p>
          ) : (
            <>
              <p className="text-foreground">{state.result.shipped} shipped, {state.result.failed.length} failed.</p>
              <ul className="mt-1 list-disc pl-5 text-muted-foreground">
                {state.result.failed.map((failure) => (
                  <li key={failure.id}>
                    #{failure.id.slice(0, 6).toUpperCase()}: {failure.message}
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
      ) : null}
    </div>
  );
}
