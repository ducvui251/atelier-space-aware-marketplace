"use client";

import * as React from "react";
import { Star } from "lucide-react";
import { Button } from "@/components/ui/button";
import { apiFetch, requestError } from "@/lib/client/api";
import { cn } from "@/lib/utils";

type Review = { rating: number; comment?: string };

function Stars({ rating, onPick }: { rating: number; onPick?: (value: number) => void }) {
  return (
    <div className="flex items-center gap-1" role={onPick ? undefined : "img"} aria-label={onPick ? undefined : `Rated ${rating} out of 5 stars`}>
      {[1, 2, 3, 4, 5].map((value) => {
        const star = <Star className={cn("size-5 transition-colors duration-150", value <= rating ? "fill-warning text-warning" : "text-subdued")} />;
        return onPick ? (
          // the star just picked pops once (the class is added when the pick moves here)
          <button key={value} type="button" aria-label={`${value} stars`} aria-pressed={value === rating} onClick={() => onPick(value)} className={cn("focus-ring", value === rating && "star-pop")}>{star}</button>
        ) : (
          <span key={value}>{star}</span>
        );
      })}
    </div>
  );
}

/**
 * A completed order starts with a "Rate this order" button, no stars. Pressing it opens the stars and the comment box (Submit review
 * stays off until a star is picked). Once the buyer has reviewed it (`review`, from the order list, or just sent) the card shows that
 * review with Edit review. `onSaved` runs after each successful save. `actions` (Request return, Report a problem) sit in the same row
 * as the button, right after it, so the card's buttons are one tidy line instead of two stacked groups.
 */
export function ReviewForm({ orderId, review, onSaved, actions }: { orderId: string; review?: Review; onSaved?: () => void; actions?: React.ReactNode }) {
  const [saved, setSaved] = React.useState<Review | undefined>(review);
  const [open, setOpen] = React.useState(false);
  const [rating, setRating] = React.useState(review?.rating ?? 0);
  const [comment, setComment] = React.useState(review?.comment ?? "");
  const [submitting, setSubmitting] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  // The order list can arrive after the first paint, or again after a save: take its review (not while the buyer types one).
  React.useEffect(() => {
    if (review) { setSaved(review); setRating(review.rating); setComment(review.comment ?? ""); }
  }, [review?.rating, review?.comment]); // eslint-disable-line react-hooks/exhaustive-deps

  if (saved && !open) {
    return (
      <div className="review-open flex flex-col gap-2">
        <p className="text-body-sm font-medium text-foreground">Your review</p>
        <Stars rating={saved.rating} />
        {saved.comment ? <p className="text-body-sm text-foreground">{saved.comment}</p> : null}
        <div className="flex flex-wrap items-start gap-2">
          <Button size="sm" variant="outline" onClick={() => setOpen(true)}>Edit review</Button>
          {actions}
        </div>
      </div>
    );
  }

  if (!saved && !open) {
    return (
      <div className="flex flex-wrap items-start gap-2">
        <Button size="sm" onClick={() => setOpen(true)}>Rate this order</Button>
        {actions}
      </div>
    );
  }

  return (
    <div className="review-open flex flex-col gap-2">
      <p className="text-body-sm font-medium text-foreground">{saved ? "Edit your review" : "How was your order?"}</p>
      <Stars rating={rating} onPick={setRating} />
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
          disabled={submitting || rating < 1}
          onClick={async () => {
            if (submitting || rating < 1) return;
            setSubmitting(true);
            try {
              const text = comment.trim();
              const failed = await requestError(
                apiFetch(`/api/orders/${encodeURIComponent(orderId)}/reviews`, {
                  method: "POST",
                  body: JSON.stringify({ rating, comment: text || undefined }),
                }),
                "Couldn't send your review. Please try again.",
              );
              setError(failed);
              if (!failed) {
                setSaved({ rating, ...(text ? { comment: text } : {}) });
                setOpen(false);
                onSaved?.();
              }
            } finally {
              setSubmitting(false);
            }
          }}
        >
          {submitting ? "Submitting…" : saved ? "Save review" : "Submit review"}
        </Button>
        <Button size="sm" variant="ghost" disabled={submitting} onClick={() => { setRating(saved?.rating ?? 0); setComment(saved?.comment ?? ""); setError(null); setOpen(false); }}>
          Cancel
        </Button>
        {actions}
      </div>
      {error ? <p role="alert" className="text-caption text-destructive">{error}</p> : null}
    </div>
  );
}
