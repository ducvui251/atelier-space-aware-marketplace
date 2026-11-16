"use client";

import { AdminPageTitle } from "@/components/admin/AdminPageTitle";
import * as React from "react";
import Link from "next/link";
import { AlertTriangle, ArrowLeft, GalleryVerticalEnd } from "lucide-react";
import type { Exhibition } from "@atelier/contracts";
import { PageContainer } from "@/components/layout/PageContainer";
import { RequireRole } from "@/components/auth/RequireRole";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { FilterSelect } from "@/components/ui/filter-select";
import { Skeleton } from "@/components/ui/skeleton";
import { SearchInput } from "@/components/discovery/SearchInput";
import { ExhibitionModal, statusBadgeVariant } from "@/components/admin/ExhibitionDetail";
import { NewExhibitionButton } from "@/components/admin/NewExhibition";
import { ArtworkImage } from "@/components/artwork/ArtworkImage";
import { useApiResource } from "@/lib/client/hooks";
import type { Artwork } from "@/types";
import { EXHIBITION_STATUS_FILTERS, exhibitionStatusLabel, filterExhibitions, type ExhibitionStatusFilter } from "@/lib/admin-exhibitions";

/** A small picture of the exhibition: its first hung artwork (what the public cards use), or a gallery icon when it has none yet. */
function ExhibitionThumb({ artworkId, title }: { artworkId?: string; title: string }) {
  const { data: artwork } = useApiResource<Artwork>(artworkId ? `/api/artworks/${encodeURIComponent(artworkId)}` : null);
  return (
    <div className="relative flex size-10 items-center justify-center overflow-hidden rounded bg-muted text-muted-foreground">
      {artwork?.imageUrl ? <ArtworkImage src={artwork.imageUrl} alt={title} fill sizes="40px" className="object-cover" /> : <GalleryVerticalEnd className="size-4" aria-hidden />}
    </div>
  );
}

/** Every exhibition on the site, inside the admin area: look at one, publish or unpublish it, delete it. */
function AdminExhibitionsView() {
  const { data, loading, error, refresh } = useApiResource<{ items: Exhibition[]; total: number }>("/api/exhibitions");
  const [status, setStatus] = React.useState<ExhibitionStatusFilter>("all");
  const [text, setText] = React.useState("");
  const [openId, setOpenId] = React.useState<string | null>(null);
  const all = data?.items ?? [];
  const shown = filterExhibitions(all, status, text);
  const open = all.find((exhibition) => exhibition.id === openId) ?? null;

  return (
    <>
      <Link href="/admin" className="focus-ring inline-flex items-center gap-2 text-body-sm text-muted-foreground transition-colors hover:text-foreground">
        <ArrowLeft className="size-4" />
        Back to admin overview
      </Link>

      <div className="mt-5 flex flex-wrap items-end justify-between gap-4">
        <div>
          <AdminPageTitle>Exhibitions</AdminPageTitle>
          <p className="text-body-sm text-muted-foreground">{shown.length} of {all.length} exhibition{all.length === 1 ? "" : "s"} · select one for details</p>
        </div>
        <div className="flex flex-wrap items-end gap-3">
          <NewExhibitionButton />
          <div className="flex w-60 flex-col gap-1.5">
            <span className="eyebrow">Search</span>
            <SearchInput id="admin-exhibition-search" placeholder="Title or address…" ariaLabel="Search exhibitions" onChange={setText} />
          </div>
          <FilterSelect
            label="Status"
            eyebrow
            value={status}
            options={EXHIBITION_STATUS_FILTERS.map((option) => ({ value: option, label: option === "all" ? "All statuses" : exhibitionStatusLabel(option) }))}
            onChange={setStatus}
          />
        </div>
      </div>

      <div className="mt-5">
        {loading ? (
          <div className="flex flex-col gap-1.5">{Array.from({ length: 6 }, (_, i) => <Skeleton key={i} className="h-14 w-full rounded-md" />)}</div>
        ) : error ? (
          <EmptyState icon={AlertTriangle} title="Couldn't load exhibitions" description={error} action={<Button variant="outline" onClick={refresh}>Retry</Button>} />
        ) : shown.length === 0 ? (
          <EmptyState icon={GalleryVerticalEnd} title="No exhibitions" description={all.length === 0 ? "Nothing has been created yet. Use New exhibition to start one." : "No exhibition matches this filter."} />
        ) : (
          <ul className="flex flex-col gap-1.5">
            {shown.map((exhibition) => (
              <li key={exhibition.id}>
                <button
                  type="button"
                  onClick={() => setOpenId(exhibition.id)}
                  className="focus-ring grid w-full grid-cols-[40px_minmax(0,1fr)_auto] items-center gap-3 rounded-md border border-border bg-surface px-3 py-2 text-left transition-colors hover:border-border-strong hover:bg-muted/40 sm:grid-cols-[40px_minmax(0,1.6fr)_minmax(0,1fr)_88px_110px]"
                >
                  <ExhibitionThumb artworkId={exhibition.previewArtworkId} title={exhibition.title} />
                  <div className="min-w-0">
                    <p className="truncate text-body-sm font-medium text-foreground">{exhibition.title}</p>
                    <p className="truncate text-caption text-muted-foreground">/exhibitions/{exhibition.slug}</p>
                  </div>
                  <p className="hidden truncate text-caption text-muted-foreground sm:block">{exhibition.type === "public" ? "Group exhibition" : "Curated exhibition"}</p>
                  <p className="hidden text-right text-caption text-muted-foreground sm:block">{exhibition.artworkCount} artwork{exhibition.artworkCount === 1 ? "" : "s"}</p>
                  <Badge variant={statusBadgeVariant(exhibition.status)} className="justify-center">{exhibitionStatusLabel(exhibition.status)}</Badge>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      <ExhibitionModal exhibition={open} onClose={() => setOpenId(null)} onChanged={refresh} />
    </>
  );
}

export default function AdminExhibitionsPage() {
  return (
    <PageContainer className="py-8">
      <RequireRole role="admin">
        <AdminExhibitionsView />
      </RequireRole>
    </PageContainer>
  );
}
