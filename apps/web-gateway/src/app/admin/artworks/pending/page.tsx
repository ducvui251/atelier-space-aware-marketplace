"use client";

import { AdminPageTitle } from "@/components/admin/AdminPageTitle";
import * as React from "react";
import { Suspense } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowLeft, ImageOff } from "lucide-react";
import { PageContainer } from "@/components/layout/PageContainer";
import { RequireRole } from "@/components/auth/RequireRole";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState } from "@/components/ui/empty-state";
import { ArtworkImage } from "@/components/artwork/ArtworkImage";
import { ReviewActions } from "@/components/admin/ReviewActions";
import { ReasonBadge } from "@/components/admin/ArtworkReviewFields";
import { AdminArtworkModal } from "@/components/admin/AdminArtworkModal";
import { useApiResource } from "@/lib/client/hooks";
import { apiFetch } from "@/lib/client/api";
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
  onApprove: () => Promise<void>;
  onReject: (reason: string) => Promise<void>;
}) {
  return (
    <div className="flex flex-wrap items-center gap-4 rounded-lg border border-border bg-surface p-4">
      <button
        type="button"
        onClick={onOpen}
        className="focus-ring flex min-w-[220px] flex-1 flex-wrap items-center gap-x-4 gap-y-2 rounded-md text-left"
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
      <ReviewActions onApprove={onApprove} onReject={onReject} />
    </div>
  );
}

function PendingArtworksQueue() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { data, loading, error, refresh } = useApiResource<{ artists: unknown[]; artworks: Artwork[] }>("/api/admin/verification-queue");
  // A decided artwork leaves the list at once; the server already waited for the read model, this just covers a slow catch-up.
  const [decided, setDecided] = React.useState<string[]>([]);
  const pendingArtworks = React.useMemo(() => (data?.artworks ?? []).filter((artwork) => !decided.includes(artwork.id)), [data, decided]);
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
    setDecided((current) => [...current, id]);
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

      <AdminPageTitle>Artworks pending review {loading ? "" : `(${pendingArtworks.length})`}</AdminPageTitle>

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

      <AdminArtworkModal
        artwork={selected}
        open={selected !== null}
        onOpenChange={(open) => (open ? null : closeModal())}
        review={selected ? { onApprove: () => reviewArtwork(selected.id, "verified"), onReject: (reason) => reviewArtwork(selected.id, "rejected", reason) } : undefined}
        onChanged={() => { setDecided((current) => (selected ? [...current, selected.id] : current)); closeModal(); refresh(); }}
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
