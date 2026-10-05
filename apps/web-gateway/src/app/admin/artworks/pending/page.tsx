"use client";

import * as React from "react";
import { Suspense } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { ArrowLeft, ImageOff, X } from "lucide-react";
import { PageContainer } from "@/components/layout/PageContainer";
import { RequireRole } from "@/components/auth/RequireRole";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState } from "@/components/ui/empty-state";
import { ArtworkImage } from "@/components/artwork/ArtworkImage";
import { Field, ReasonBadge, WhatChanged } from "@/components/admin/ArtworkReviewFields";
import { useApiResource } from "@/lib/client/hooks";
import { apiFetch } from "@/lib/client/api";
import { formatPrice } from "@/lib/utils";
import type { Artwork } from "@/types";

/**
 * The thumbnail/title/badge area opens the review popup (below);
 * Approve/Reject sit beside it as their own buttons — not nested inside
 * that trigger (nested <button>s are invalid HTML) — so an admin who
 * doesn't need the detail view can still review in one click.
 */
function ArtworkRow({
  artwork,
  onOpen,
  onApprove,
  onReject,
}: {
  artwork: Artwork;
  onOpen: () => void;
  onApprove: () => void;
  onReject: (reason: string) => void;
}) {
  const [rejecting, setRejecting] = React.useState(false);
  const [reason, setReason] = React.useState("");

  return (
    <div className="flex flex-wrap items-center gap-4 rounded-lg border border-border bg-surface p-4">
      <button
        type="button"
        onClick={onOpen}
        className="focus-ring flex min-w-[220px] flex-1 items-center gap-4 rounded-md text-left"
      >
        <div className="relative size-16 shrink-0 overflow-hidden rounded-md bg-muted">
          <ArtworkImage src={artwork.imageUrl} alt={artwork.title} fill sizes="64px" className="object-cover" />
        </div>
        <div className="min-w-[140px] flex-1">
          <p className="text-body font-medium text-foreground">{artwork.title}</p>
          <p className="text-caption text-muted-foreground">{artwork.artist} · {artwork.medium}</p>
        </div>
        <ReasonBadge artwork={artwork} />
      </button>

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

/** The review popup — image, price, "what changed", the full field grid, and (View in detail / Approve / Reject) actions. */
function ArtworkReviewModal({
  artwork,
  open,
  onOpenChange,
  onApprove,
  onReject,
}: {
  artwork: Artwork | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onApprove: () => void;
  onReject: (reason: string) => void;
}) {
  const [rejecting, setRejecting] = React.useState(false);
  const [reason, setReason] = React.useState("");

  React.useEffect(() => {
    if (!open) {
      setRejecting(false);
      setReason("");
    }
  }, [open]);

  if (!artwork) return null;

  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-foreground/40 backdrop-blur-[2px] data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=closed]:animate-out data-[state=closed]:fade-out-0" />
        <DialogPrimitive.Content className="fixed left-1/2 top-1/2 z-50 max-h-[85vh] w-[min(94vw,640px)] -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-lg border border-border bg-surface p-6 shadow-lg data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95 data-[state=closed]:animate-out data-[state=closed]:fade-out-0">
          <DialogPrimitive.Close className="focus-ring absolute right-3 top-3 flex size-8 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted">
            <X className="size-4" />
            <span className="sr-only">Close</span>
          </DialogPrimitive.Close>

          <div className="flex items-start gap-4 pr-8">
            <div className="relative size-20 shrink-0 overflow-hidden rounded-md bg-muted">
              <ArtworkImage src={artwork.imageUrl} alt={artwork.title} fill sizes="80px" className="object-cover" />
            </div>
            <div className="min-w-0 flex-1">
              <DialogPrimitive.Title className="truncate text-h3 font-medium text-foreground">{artwork.title}</DialogPrimitive.Title>
              <DialogPrimitive.Description className="mt-0.5 text-caption text-muted-foreground">
                {artwork.artist} · {formatPrice(artwork.price, artwork.currency)}
              </DialogPrimitive.Description>
              <div className="mt-2">
                <ReasonBadge artwork={artwork} />
              </div>
            </div>
          </div>

          <div className="mt-5">
            <WhatChanged artwork={artwork} />
          </div>

          <div className="mt-5 grid gap-4 border-t border-border pt-5 sm:grid-cols-2">
            <Field label="Medium">{artwork.medium || "—"}</Field>
            <Field label="Edition">{artwork.editionType === "limited-edition" ? "Limited edition" : "Original"}</Field>
            <Field label="Dimensions">{artwork.widthCm} × {artwork.heightCm} cm</Field>
            <Field label="Year">{artwork.year || "—"}</Field>
            <Field label="Submitted">{new Date(artwork.createdAt).toLocaleString("en-US")}</Field>
            <Field label="Last edited">{new Date(artwork.updatedAt).toLocaleString("en-US")}</Field>
          </div>

          {artwork.description ? (
            <div className="mt-5">
              <Field label="Description">{artwork.description}</Field>
            </div>
          ) : null}

          <div className="mt-6 border-t border-border pt-5">
            {rejecting ? (
              <div className="flex flex-wrap items-center gap-2">
                <Input
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder="Rejection reason"
                  className="h-9 min-w-[220px] flex-1"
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
              <div className="flex flex-wrap gap-2">
                <Button variant="secondary" asChild>
                  <Link href={`/admin/artworks/${encodeURIComponent(artwork.id)}/form`}>View in detail</Link>
                </Button>
                <Button onClick={onApprove}>Approve</Button>
                <Button variant="outline" onClick={() => setRejecting(true)}>
                  Reject
                </Button>
              </div>
            )}
          </div>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}

function PendingArtworksQueue() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { data, loading, error, refresh } = useApiResource<{ artists: unknown[]; artworks: Artwork[] }>("/api/admin/verification-queue");
  const pendingArtworks = data?.artworks ?? [];
  const [selectedId, setSelectedId] = React.useState<string | null>(null);

  // Deep link from the notification bell (?artwork=<id>) opens straight to
  // that artwork's popup instead of dropping the admin into the flat list
  // to go find it themselves.
  const deepLinkId = searchParams.get("artwork");
  React.useEffect(() => {
    if (deepLinkId && pendingArtworks.some((artwork) => artwork.id === deepLinkId)) {
      setSelectedId(deepLinkId);
    }
  }, [deepLinkId, pendingArtworks]);

  const selected = pendingArtworks.find((artwork) => artwork.id === selectedId) ?? null;

  function closeModal() {
    setSelectedId(null);
    if (deepLinkId) router.replace("/admin/artworks/pending");
  }

  async function reviewArtwork(id: string, status: "verified" | "rejected", note?: string) {
    await apiFetch(`/api/admin/artworks/${encodeURIComponent(id)}/review`, { method: "POST", body: JSON.stringify({ status, note }) });
    closeModal();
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
              onOpen={() => setSelectedId(artwork.id)}
              onApprove={() => reviewArtwork(artwork.id, "verified")}
              onReject={(reason) => reviewArtwork(artwork.id, "rejected", reason)}
            />
          ))}
        </div>
      )}

      <ArtworkReviewModal
        artwork={selected}
        open={selected !== null}
        onOpenChange={(open) => (open ? null : closeModal())}
        onApprove={() => selected && reviewArtwork(selected.id, "verified")}
        onReject={(reason) => selected && reviewArtwork(selected.id, "rejected", reason)}
      />
    </>
  );
}

export default function PendingArtworksPage() {
  return (
    <PageContainer className="py-10">
      <RequireRole role="admin">
        <Suspense fallback={null}>
          <PendingArtworksQueue />
        </Suspense>
      </RequireRole>
    </PageContainer>
  );
}
