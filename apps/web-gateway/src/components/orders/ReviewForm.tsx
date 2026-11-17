"use client";

import * as React from "react";
import { Star } from "lucide-react";
import { Button } from "@/components/ui/button";
import { apiFetch, requestError } from "@/lib/client/api";
import { cn } from "@/lib/utils";

/**
 * Stars, a comment and Submit review for a completed order. `actions` (Request return, Report a problem) sit in the same row as the
 * submit button, right after it, so the card's buttons are one tidy line instead of two stacked groups.
 */
export function ReviewForm({ orderId, actions }: { orderId: string; actions?: React.ReactNode }) {
  const [rating, setRating] = React.useState(5);
  const [comment, setComment] = React.useState("");
  const [submitted, setSubmitted] = React.useState(false);
  const [submitting, setSubmitting] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  if (submitted) {
    return (
      <div className="flex flex-wrap items-start gap-2">
        <p className="py-1.5 text-caption text-success-foreground">Thanks for your review!</p>
        {actions}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center gap-1">
        {[1, 2, 3, 4, 5].map((value) => (
          <button key={value} type="button" aria-label={`${value} stars`} onClick={() => setRating(value)} className="focus-ring">
            <Star className={cn("size-5", value <= rating ? "fill-warning text-warning" : "text-subdued")} />
          </button>
        ))}
      </div>
      <textarea
        value={comment}
        onChange={(e) => setComment(e.target.value)}
        rows={2}
        placeholder="Your comment (optional)"
        className="focus-ring w-full rounded-md border border-border bg-surface px-3 py-2 text-body-sm text-foreground placeholder:text-subdued"
      />
      <div className="flex flex-wrap items-start gap-2">
        <Button
          size="sm"
          disabled={submitting}
          onClick={async () => {
            if (submitting) return;
            setSubmitting(true);
            try {
              const failed = await requestError(
                apiFetch(`/api/orders/${encodeURIComponent(orderId)}/reviews`, {
                  method: "POST",
                  body: JSON.stringify({ rating, comment: comment || undefined }),
                }),
                "Couldn't send your review. Please try again.",
              );
              setError(failed);
              if (!failed) setSubmitted(true);
            } finally {
              setSubmitting(false);
            }
          }}
        >
          {submitting ? "Submitting…" : "Submit review"}
        </Button>
        {actions}
      </div>
      {error ? <p role="alert" className="text-caption text-destructive">{error}</p> : null}
    </div>
  );
}
