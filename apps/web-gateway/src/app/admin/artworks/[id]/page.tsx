"use client";

import * as React from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { ArrowLeft, PackageSearch } from "lucide-react";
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
 * The admin-only counterpart to the artist's own edit page — that route
 * (/artist/artworks/[id]/edit) is ownership-checked against the signed-in
 * artist and 404s for anyone else, so it can't be reused here. This is the
 * "view in detail" destination for both the review queue's rows and a
 * notification's deep link: read-only, same underlying data, always in
 * sync because it fetches live rather than carrying a stale copy.
 */
function ArtworkDetailView() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const { data: artwork, loading, error, refresh } = useApiResource<Artwork>(`/api/admin/artworks/${encodeURIComponent(params.id)}`);
  const [rejecting, setRejecting] = React.useState(false);
  const [reason, setReason] = React.useState("");
  const [submitting, setSubmitting] = React.useState(false);

  async function review(status: "verified" | "rejected", note?: string) {
    setSubmitting(true);
    try {
      await apiFetch(`/api/admin/artworks/${encodeURIComponent(params.id)}/review`, { method: "POST", body: JSON.stringify({ status, note }) });
      router.push("/admin/artworks/pending");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <>
      <Link
        href="/admin/artworks/pending"
        className="focus-ring inline-flex items-center gap-2 text-body-sm text-muted-foreground transition-colors hover:text-foreground"
      >
        <ArrowLeft className="size-4" />
        Back to pending queue
      </Link>

      {loading ? (
        <div className="mt-8 flex flex-col gap-4">
          <Skeleton className="h-24 w-full rounded-lg" />
          <Skeleton className="h-48 w-full rounded-lg" />
        </div>
      ) : error || !artwork ? (
        <div className="mt-8">
          <EmptyState
            icon={PackageSearch}
            title="Artwork not found"
            description="It may have already been reviewed, or the link is out of date."
            action={
              <Button asChild variant="outline">
                <Link href="/admin/artworks/pending">Back to pending queue</Link>
              </Button>
            }
          />
        </div>
      ) : (
        <div className="mt-6 max-w-2xl">
          <div className="flex items-start gap-4">
            <div className="relative size-24 shrink-0 overflow-hidden rounded-md bg-muted">
              <ArtworkImage src={artwork.imageUrl} alt={artwork.title} fill sizes="96px" className="object-cover" />
            </div>
            <div className="min-w-0 flex-1">
              <h1 className="font-display text-h2 text-foreground">{artwork.title}</h1>
              <p className="mt-1 text-body-sm text-muted-foreground">
                {artwork.artist} · {formatPrice(artwork.price, artwork.currency)}
              </p>
              <div className="mt-2 flex flex-wrap items-center gap-3">
                <ReasonBadge artwork={artwork} />
                <Link
                  href={`/admin/artworks/${encodeURIComponent(artwork.id)}/form`}
                  className="focus-ring text-caption text-muted-foreground underline underline-offset-2 transition-colors hover:text-foreground"
                >
                  View full form
                </Link>
              </div>
            </div>
          </div>

          <div className="mt-6">
            <WhatChanged artwork={artwork} />
          </div>

          <div className="mt-6 grid gap-4 rounded-lg border border-border bg-surface p-5 sm:grid-cols-2">
            <Field label="Medium">{artwork.medium || "—"}</Field>
            <Field label="Edition">{artwork.editionType === "limited-edition" ? "Limited edition" : "Original"}</Field>
            <Field label="Dimensions">{artwork.widthCm} × {artwork.heightCm} cm</Field>
            <Field label="Year">{artwork.year || "—"}</Field>
            <Field label="Submitted">{new Date(artwork.createdAt).toLocaleString("en-US")}</Field>
            <Field label="Last edited">{new Date(artwork.updatedAt).toLocaleString("en-US")}</Field>
          </div>

          {artwork.description ? (
            <div className="mt-5 rounded-lg border border-border bg-surface p-5">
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
                <Button size="sm" variant="outline" disabled={!reason.trim() || submitting} onClick={() => review("rejected", reason.trim())}>
                  Confirm reject
                </Button>
                <Button size="sm" variant="ghost" onClick={() => setRejecting(false)}>
                  Cancel
                </Button>
              </div>
            ) : (
              <div className="flex gap-2">
                <Button disabled={submitting} onClick={() => review("verified")}>
                  Approve
                </Button>
                <Button variant="outline" disabled={submitting} onClick={() => setRejecting(true)}>
                  Reject
                </Button>
                <Button variant="ghost" onClick={refresh}>
                  Refresh
                </Button>
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
}

export default function AdminArtworkDetailPage() {
  return (
    <PageContainer className="py-16">
      <RequireRole role="admin">
        <ArtworkDetailView />
      </RequireRole>
    </PageContainer>
  );
}
