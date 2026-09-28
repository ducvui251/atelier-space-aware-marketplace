import { PenLine, Sparkles } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import type { Artwork } from "@/types";

/** Identical createdAt/updatedAt means the artwork has never been edited since it was first submitted — see the Artwork type doc in packages/contracts/src/index.ts. */
export function isFirstSubmission(artwork: Artwork): boolean {
  return artwork.createdAt === artwork.updatedAt;
}

export function ReasonBadge({ artwork }: { artwork: Artwork }) {
  return isFirstSubmission(artwork) ? (
    <Badge variant="success" className="flex w-fit items-center gap-1">
      <Sparkles className="size-3" />
      New submission
    </Badge>
  ) : (
    <Badge variant="warning" className="flex w-fit items-center gap-1">
      <PenLine className="size-3" />
      Resubmitted after edit
    </Badge>
  );
}

export function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <p className="text-caption font-medium text-muted-foreground">{label}</p>
      <div className="mt-0.5 text-body-sm text-foreground">{children}</div>
    </div>
  );
}

/**
 * Field-level diff from the artist's last edit (Artwork.pendingChanges,
 * set by updatePersistedArtwork — see the type doc). Marks the old value
 * struck through and the new value in a highlighted chip so an admin who
 * hasn't looked at this artwork in a while can tell what actually changed
 * without re-deriving it from memory.
 */
export function WhatChanged({ artwork }: { artwork: Artwork }) {
  if (!artwork.pendingChanges || artwork.pendingChanges.length === 0) return null;
  return (
    <div className="rounded-lg border border-warning-soft bg-warning-soft/50 p-4">
      <p className="flex items-center gap-1.5 text-caption font-medium uppercase tracking-wide text-warning-foreground">
        <PenLine className="size-3.5" />
        What changed
      </p>
      <div className="mt-3 flex flex-col gap-2">
        {artwork.pendingChanges.map((change) => (
          <div key={change.field} className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 text-body-sm">
            <span className="font-medium text-foreground">{change.label}:</span>
            <span className="text-muted-foreground line-through">{change.from}</span>
            <span aria-hidden className="text-muted-foreground">→</span>
            <span className="rounded bg-surface px-1.5 py-0.5 font-medium text-warning-foreground ring-1 ring-warning-soft">
              {change.to}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
