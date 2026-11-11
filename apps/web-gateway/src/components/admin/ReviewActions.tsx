"use client";

import * as React from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export type ReviewActionsState = { rejecting: boolean; reason: string; busy: "approve" | "reject" | null; error: string | null };

export function reviewErrorMessage(error: unknown): string {
  return error instanceof Error && error.message ? error.message : "That didn't work. Try again.";
}

/** Approve / Reject (with a reason) for one queue item. Hook-free so its markup can be tested. */
export function ReviewActionsView({ state, leading, onApprove, onStartReject, onCancelReject, onReason, onConfirmReject }: {
  state: ReviewActionsState;
  leading?: React.ReactNode;
  onApprove: () => void;
  onStartReject: () => void;
  onCancelReject: () => void;
  onReason: (value: string) => void;
  onConfirmReject: () => void;
}) {
  const { rejecting, reason, busy, error } = state;
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      {rejecting ? (
        <div className="flex min-w-[260px] flex-1 flex-wrap items-center gap-2">
          <Input value={reason} onChange={(event) => onReason(event.target.value)} placeholder="Rejection reason" className="h-9 min-w-[200px] flex-1" autoFocus />
          <Button size="sm" variant="outline" disabled={busy !== null || !reason.trim()} onClick={onConfirmReject}>
            {busy === "reject" ? "Rejecting…" : "Confirm reject"}
          </Button>
          <Button size="sm" variant="ghost" disabled={busy !== null} onClick={onCancelReject}>
            Cancel
          </Button>
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          {leading}
          <Button size="sm" disabled={busy !== null} onClick={onApprove}>
            {busy === "approve" ? "Approving…" : "Approve"}
          </Button>
          <Button size="sm" variant="outline" className="text-destructive-foreground" disabled={busy !== null} onClick={onStartReject}>
            Reject
          </Button>
        </div>
      )}
      {error ? <p role="alert" className="text-caption text-destructive-foreground">{error}</p> : null}
    </div>
  );
}

/**
 * Runs the review and keeps the buttons disabled while it is in flight, so a second click cannot repeat it and the
 * admin sees that something is happening. A failure is shown here instead of being lost.
 */
export function ReviewActions({ onApprove, onReject, leading, onDone }: {
  onApprove: () => Promise<void>;
  onReject: (reason: string) => Promise<void>;
  leading?: React.ReactNode;
  /** Called after a review went through (e.g. close a popup). */
  onDone?: () => void;
}) {
  const [state, setState] = React.useState<ReviewActionsState>({ rejecting: false, reason: "", busy: null, error: null });
  const patch = (next: Partial<ReviewActionsState>) => setState((current) => ({ ...current, ...next }));

  async function run(kind: "approve" | "reject", action: () => Promise<void>) {
    patch({ busy: kind, error: null });
    try {
      await action();
      onDone?.();
    } catch (error) {
      patch({ error: reviewErrorMessage(error) });
    } finally {
      patch({ busy: null });
    }
  }

  return (
    <ReviewActionsView
      state={state}
      leading={leading}
      onApprove={() => void run("approve", onApprove)}
      onStartReject={() => patch({ rejecting: true, error: null })}
      onCancelReject={() => patch({ rejecting: false, reason: "" })}
      onReason={(reason) => patch({ reason })}
      onConfirmReject={() => void run("reject", () => onReject(state.reason.trim()))}
    />
  );
}
