"use client";

import { ArtworkImage } from "@/components/artwork/ArtworkImage";
import { ReviewActions } from "./ReviewActions";

export function ReviewRow({
  title,
  subtitle,
  imageUrl,
  note,
  onApprove,
  onReject,
}: {
  title: string;
  subtitle: string;
  imageUrl: string;
  /** Extra context for the reviewer, e.g. what a resubmitting artist wrote. */
  note?: string;
  onApprove: () => Promise<void>;
  onReject: (reason: string) => Promise<void>;
}) {
  return (
    <div className="flex flex-wrap items-center gap-4 rounded-lg border border-border bg-surface p-4">
      <div className="relative size-16 shrink-0 overflow-hidden rounded-md bg-muted">
        <ArtworkImage src={imageUrl} alt={title} fill sizes="64px" className="object-cover" />
      </div>
      <div className="min-w-[180px] flex-1">
        <p className="text-body font-medium text-foreground">{title}</p>
        <p className="text-caption text-muted-foreground">{subtitle}</p>
        {note ? <p className="mt-1 whitespace-pre-wrap break-words text-caption text-foreground">{note}</p> : null}
      </div>
      <ReviewActions onApprove={onApprove} onReject={onReject} />
    </div>
  );
}
