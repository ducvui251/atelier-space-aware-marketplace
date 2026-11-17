"use client";

import { AdminPageTitle } from "@/components/admin/AdminPageTitle";
import Link from "next/link";
import { useParams } from "next/navigation";
import { ArrowLeft, PackageSearch } from "lucide-react";
import { PageContainer } from "@/components/layout/PageContainer";
import { RequireRole } from "@/components/auth/RequireRole";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState } from "@/components/ui/empty-state";
import { ArtworkForm } from "@/components/artwork/ArtworkForm";
import { useApiResource } from "@/lib/client/hooks";
import type { Artwork } from "@/types";

/**
 * The exact same field layout the artist filled in (ArtworkForm, disabled)
 * — not a second, differently-curated read-out of the data. The review
 * summary at /admin/artworks/[id] already covers what changed and the
 * key facts; this exists for when an admin wants every field verbatim,
 * including ones the summary doesn't surface (COA URL, exact currency
 * code) as the artist actually entered them.
 */
function ArtworkFormView() {
  const params = useParams<{ id: string }>();
  const { data: artwork, loading, error } = useApiResource<Artwork>(`/api/admin/artworks/${encodeURIComponent(params.id)}`);

  return (
    <>
      <Link
        href={`/admin/artworks/pending?artwork=${encodeURIComponent(params.id)}`}
        className="focus-ring inline-flex items-center gap-2 text-body-sm text-muted-foreground transition-colors hover:text-foreground"
      >
        <ArrowLeft className="size-4" />
        Back to review popup
      </Link>

      <AdminPageTitle>{loading ? "Artwork form" : artwork?.title ?? "Artwork form"}</AdminPageTitle>
      <p className="mt-6 text-body-sm text-muted-foreground">Exactly as the artist submitted it — read-only.</p>

      {loading ? (
        <div className="mt-8 flex flex-col gap-3">
          <Skeleton className="h-64 w-full max-w-2xl rounded-lg" />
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
        <div className="mt-8">
          <ArtworkForm initial={artwork} readOnly />
        </div>
      )}
    </>
  );
}

export default function AdminArtworkFormPage() {
  return (
    <PageContainer className="py-10">
      <RequireRole role="admin">
        <ArtworkFormView />
      </RequireRole>
    </PageContainer>
  );
}
