"use client";

import * as React from "react";
import Link from "next/link";
import { ArrowLeft, ImageOff } from "lucide-react";
import { PageContainer } from "@/components/layout/PageContainer";
import { RequireRole } from "@/components/auth/RequireRole";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState } from "@/components/ui/empty-state";
import { ArtworkImage } from "@/components/artwork/ArtworkImage";
import { ReasonBadge } from "@/components/admin/ArtworkReviewFields";
import { useApiResource } from "@/lib/client/hooks";
import { apiFetch } from "@/lib/client/api";
import type { Artwork } from "@/types";

/**
 * The thumbnail/title/badge area links to the full detail page
 * (/admin/artworks/[id] — same destination a notification deep-links to);
 * Approve/Reject sit beside it as their own buttons so an admin who
 * doesn't need the detail view can still review in one click.
 */
function ArtworkRow({
  artwork,
  onApprove,
  onReject,
}: {
  artwork: Artwork;
  onApprove: () => void;
  onReject: (reason: string) => void;
}) {
  const [rejecting, setRejecting] = React.useState(false);
  const [reason, setReason] = React.useState("");

  return (
    <div className="flex flex-wrap items-center gap-4 rounded-lg border border-border bg-surface p-4">
      <Link
        href={`/admin/artworks/${encodeURIComponent(artwork.id)}`}
        className="focus-ring flex min-w-[220px] flex-1 items-center gap-4 rounded-md text-left transition-colors hover:bg-muted/40"
      >
        <div className="relative size-16 shrink-0 overflow-hidden rounded-md bg-muted">
          <ArtworkImage src={artwork.imageUrl} alt={artwork.title} fill sizes="64px" className="object-cover" />
        </div>
        <div className="min-w-[140px] flex-1">
          <p className="text-body font-medium text-foreground">{artwork.title}</p>
          <p className="text-caption text-muted-foreground">{artwork.artist} · {artwork.medium}</p>
        </div>
        <ReasonBadge artwork={artwork} />
      </Link>

      {rejecting ? (
        <div className="flex min-w-[260px] flex-1 flex-wrap items-center gap-2">
          <Input
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Rejection reason"
            className="h-9 flex-1"
            autoFocus
          />
          <Button size="sm" variant="outline" disabled={!reason.trim()} onClick={() => onReject(reason.trim())}>
            Confirm reject
          </Button>
          <Button size="sm" variant="ghost" onClick={() => setRejecting(false)}>
            Cancel
          </Button>
        </div>
      ) : (
        <div className="flex shrink-0 gap-2">
          <Button size="sm" onClick={onApprove}>
            Approve
          </Button>
          <Button size="sm" variant="outline" onClick={() => setRejecting(true)}>
            Reject
          </Button>
        </div>
      )}
    </div>
  );
}

function PendingArtworksQueue() {
  const { data, loading, error, refresh } = useApiResource<{ artists: unknown[]; artworks: Artwork[] }>("/api/admin/verification-queue");
  const pendingArtworks = data?.artworks ?? [];

  async function reviewArtwork(id: string, status: "verified" | "rejected", note?: string) {
    await apiFetch(`/api/admin/artworks/${encodeURIComponent(id)}/review`, { method: "POST", body: JSON.stringify({ status, note }) });
    refresh();
  }

  return (
    <>
      <Link
        href="/admin"
        className="focus-ring inline-flex items-center gap-2 text-body-sm text-muted-foreground transition-colors hover:text-foreground"
      >
        <ArrowLeft className="size-4" />
        Back to admin overview
      </Link>

      <h1 className="mt-6 font-display text-h2 text-foreground">
        Artworks pending review {loading ? "" : `(${pendingArtworks.length})`}
      </h1>

      {error ? (
        <div className="mt-6 flex items-center justify-between gap-3 rounded-md border border-destructive bg-destructive-soft px-4 py-3 text-body-sm text-destructive-foreground">
          <span>Couldn&apos;t load the queue: {error}</span>
          <Button size="sm" variant="outline" onClick={refresh}>
            Retry
          </Button>
        </div>
      ) : loading ? (
        <div className="mt-8 flex flex-col gap-3">
          {[0, 1].map((i) => (
            <Skeleton key={i} className="h-24 w-full rounded-lg" />
          ))}
        </div>
      ) : pendingArtworks.length === 0 ? (
        <div className="mt-8">
          <EmptyState icon={ImageOff} title="No artworks pending review" description="New listings will show up here." />
        </div>
      ) : (
        <div className="mt-8 flex flex-col gap-3">
          {pendingArtworks.map((artwork) => (
            <ArtworkRow
              key={artwork.id}
              artwork={artwork}
              onApprove={() => reviewArtwork(artwork.id, "verified")}
              onReject={(reason) => reviewArtwork(artwork.id, "rejected", reason)}
            />
          ))}
        </div>
      )}
    </>
  );
}

export default function PendingArtworksPage() {
  return (
    <PageContainer className="py-16">
      <RequireRole role="admin">
        <PendingArtworksQueue />
      </RequireRole>
    </PageContainer>
  );
}
