"use client";

import * as React from "react";
import { Button } from "@/components/ui/button";
import { apiFetch, requestError } from "@/lib/client/api";
import { autoCompleteAt, buyerOrderActions, RETURN_STATUS_LABEL } from "@/lib/order-stage";
import type { Order } from "@/types";

const dateTime = (date: Date) => date.toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

function ReturnForm({ orderId, onSent }: { orderId: string; onSent: () => void }) {
  const [open, setOpen] = React.useState(false);
  const [reason, setReason] = React.useState("");
  const [submitting, setSubmitting] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  if (!open) {
    return (
      <Button size="sm" variant="outline" onClick={() => setOpen(true)}>
        Request return
      </Button>
    );
  }
  return (
    <div className="flex w-full flex-col gap-2">
      <textarea
        value={reason}
        onChange={(e) => setReason(e.target.value)}
        rows={2}
        maxLength={2000}
        aria-label="Why do you want to return this order?"
        placeholder="Why do you want to return it? (damaged, not as described…)"
        className="focus-ring w-full rounded-md border border-border bg-surface px-3 py-2 text-body-sm text-foreground placeholder:text-subdued"
      />
      <div className="flex flex-wrap items-center gap-2">
        <Button
          size="sm"
          disabled={!reason.trim() || submitting}
          onClick={async () => {
            setSubmitting(true);
            try {
              const failed = await requestError(
                apiFetch(`/api/orders/${encodeURIComponent(orderId)}/returns`, { method: "POST", body: JSON.stringify({ reason: reason.trim() }) }),
                "Couldn't send the return request. Please try again.",
              );
              setError(failed);
              if (!failed) onSent();
            } finally {
              setSubmitting(false);
            }
          }}
        >
          {submitting ? "Sending…" : "Submit return request"}
        </Button>
        <Button size="sm" variant="ghost" disabled={submitting} onClick={() => setOpen(false)}>
          Cancel
        </Button>
      </div>
      {error ? <p role="alert" className="text-caption text-destructive">{error}</p> : null}
    </div>
  );
}

type OrderLike = Order & { paymentStatus?: string | null };

/** The notes about an order after it shipped: when it completes by itself, and where a return request stands. */
export function OrderCompletionLines({ order, className = "mt-5" }: { order: OrderLike; now?: number; className?: string }) {
  const completesAt = order.status === "shipped" ? autoCompleteAt(order) : null;
  if (!completesAt && !order.returnStatus) return null;
  return (
    <div className={`flex flex-col gap-2 ${className}`.trim()}>
      {completesAt ? <p className="text-caption text-muted-foreground">Completes automatically on {dateTime(completesAt)} unless you mark it received.</p> : null}
      {order.returnStatus ? <p className="text-body-sm text-foreground">{RETURN_STATUS_LABEL[order.returnStatus]}</p> : null}
    </div>
  );
}

/**
 * The buttons themselves, as bare elements so any flex row can hold them: Mark as received, Request return (its reason box opens
 * below the row), then `children` (Continue checkout, Report a problem). Null when there is nothing to offer.
 */
export function OrderCompletionActions({ order, reportOpen, onChanged, onDone, now = Date.now(), children }: { order: OrderLike; reportOpen: boolean; onChanged: () => void; onDone?: (message: string) => void; now?: number; children?: React.ReactNode }) {
  const actions = buyerOrderActions(order, reportOpen, now);
  const [receiving, setReceiving] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  async function markReceived() {
    setReceiving(true);
    setError(null);
    try {
      const failed = await requestError(apiFetch(`/api/orders/${encodeURIComponent(order.id)}/confirm-received`, { method: "POST" }), "Couldn't mark this order as received. Please try again.");
      setError(failed);
      if (!failed) { onChanged(); onDone?.("Order marked as received."); }
    } finally {
      setReceiving(false);
    }
  }

  if (!actions.markReceived && !actions.requestReturn && React.Children.toArray(children).length === 0) return null;
  return (
    <>
      {actions.markReceived ? (
        <Button size="sm" disabled={receiving} onClick={markReceived}>
          {receiving ? "Saving…" : "Mark as received"}
        </Button>
      ) : null}
      {actions.requestReturn ? <ReturnForm orderId={order.id} onSent={() => { onChanged(); onDone?.("Return request sent."); }} /> : null}
      {children}
      {error ? <p role="alert" className="w-full text-caption text-destructive">{error}</p> : null}
    </>
  );
}

/** The notes, then the buttons in ONE row (for an order that has no review form to share a row with). */
export function OrderCompletion({ order, reportOpen, onChanged, onDone, now = Date.now(), children }: { order: OrderLike; reportOpen: boolean; onChanged: () => void; onDone?: (message: string) => void; now?: number; children?: React.ReactNode }) {
  const actions = buyerOrderActions(order, reportOpen, now);
  const others = React.Children.toArray(children).length > 0;
  const hasRow = actions.markReceived || actions.requestReturn || others;
  const hasNotes = order.returnStatus !== undefined || (order.status === "shipped" && autoCompleteAt(order) !== null);
  if (!hasRow && !hasNotes) return null;
  return (
    <div className="mt-5 flex flex-col gap-3">
      <OrderCompletionLines order={order} now={now} className="" />
      {hasRow ? (
        <div className="flex flex-wrap items-start gap-2">
          <OrderCompletionActions order={order} reportOpen={reportOpen} onChanged={onChanged} onDone={onDone} now={now}>{children}</OrderCompletionActions>
        </div>
      ) : null}
    </div>
  );
}
