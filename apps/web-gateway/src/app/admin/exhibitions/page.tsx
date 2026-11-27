"use client";

import { AdminPageTitle } from "@/components/admin/AdminPageTitle";
import * as React from "react";
import { AlertTriangle, GalleryVerticalEnd } from "lucide-react";
import type { Exhibition } from "@atelier/contracts";
import { AdminFitPage, AdminListHeader, AdminScroll, LIST_PANEL } from "@/components/admin/AdminFit";
import { RequireRole } from "@/components/auth/RequireRole";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { FilterSelect } from "@/components/ui/filter-select";
import { Skeleton } from "@/components/ui/skeleton";
import { SearchInput } from "@/components/discovery/SearchInput";
import { ExhibitionModal, statusBadgeVariant } from "@/components/admin/ExhibitionDetail";
import { NewExhibitionButton } from "@/components/admin/NewExhibition";
import { ExhibitionThumb } from "@/components/exhibitions/ExhibitionThumb";
import { useApiResource } from "@/lib/client/hooks";
import { exhibitionTypeLabel } from "@/lib/private-group-ui";
import { EXHIBITION_STATUS_FILTERS, exhibitionStatusLabel, filterExhibitions, type ExhibitionStatusFilter } from "@/lib/admin-exhibitions";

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
      <div className="flex flex-wrap items-end justify-between gap-4">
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

      <AdminScroll className={`mt-4 ${LIST_PANEL}`}>
        {loading ? (
          <div className="flex flex-col gap-1.5">{Array.from({ length: 6 }, (_, i) => <Skeleton key={i} className="h-14 w-full rounded-md" />)}</div>
        ) : error ? (
          <EmptyState icon={AlertTriangle} title="Couldn't load exhibitions" description={error} action={<Button variant="outline" onClick={refresh}>Retry</Button>} />
        ) : shown.length === 0 ? (
          <EmptyState icon={GalleryVerticalEnd} title="No exhibitions" description={all.length === 0 ? "Nothing has been created yet. Use New exhibition to start one." : "No exhibition matches this filter."} />
        ) : (
          <>
          <AdminListHeader className="sm:grid sm:grid-cols-[44px_minmax(0,1.6fr)_minmax(0,1fr)_minmax(0,.7fr)_110px]" labels={[[""], ["Exhibition"], ["Type"], ["Works", "right"], ["Status"]]} />
          <ul>
            {shown.map((exhibition) => (
              <li key={exhibition.id}>
                <button
                  type="button"
                  onClick={() => setOpenId(exhibition.id)}
                  className="focus-ring grid w-full grid-cols-[40px_minmax(0,1fr)_auto] items-center gap-3 border-b border-border px-4 py-2.5 text-left transition-colors hover:bg-muted/40 sm:grid-cols-[44px_minmax(0,1.6fr)_minmax(0,1fr)_minmax(0,.7fr)_110px] sm:gap-4"
                >
                  <ExhibitionThumb artworkId={exhibition.previewArtworkId} title={exhibition.title} />
                  <div className="min-w-0">
                    <p className="truncate text-body-sm font-medium text-foreground">{exhibition.title}</p>
                    <p className="truncate text-caption text-muted-foreground">/exhibitions/{exhibition.slug}</p>
                  </div>
                  <p className="hidden truncate text-caption text-muted-foreground sm:block">{exhibitionTypeLabel(exhibition.type)}</p>
                  <p className="hidden text-right text-caption text-muted-foreground sm:block">{exhibition.artworkCount} artwork{exhibition.artworkCount === 1 ? "" : "s"}</p>
                  <Badge variant={statusBadgeVariant(exhibition.status)} className="justify-center">{exhibitionStatusLabel(exhibition.status)}</Badge>
                </button>
              </li>
            ))}
          </ul>
          </>
        )}
      </AdminScroll>

      <ExhibitionModal exhibition={open} onClose={() => setOpenId(null)} onChanged={refresh} />
    </>
  );
}

export default function AdminExhibitionsPage() {
  return (
    <AdminFitPage>
      <RequireRole role="admin">
        <AdminExhibitionsView />
      </RequireRole>
    </AdminFitPage>
  );
}
