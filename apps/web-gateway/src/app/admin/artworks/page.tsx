"use client";

import { AdminPageTitle } from "@/components/admin/AdminPageTitle";
import * as React from "react";
import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { AlertTriangle, ImageOff } from "lucide-react";
import { AdminFitPage, AdminListHeader, AdminScroll, LIST_PANEL } from "@/components/admin/AdminFit";
import { RequireRole } from "@/components/auth/RequireRole";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { EmptyState } from "@/components/ui/empty-state";
import { Skeleton } from "@/components/ui/skeleton";
import { ArtworkImage } from "@/components/artwork/ArtworkImage";
import { AdminArtworkModal, statusVariant } from "@/components/admin/AdminArtworkModal";
import { formatPrice } from "@/lib/utils";
import { useApiResource } from "@/lib/client/hooks";
import { apiFetch } from "@/lib/client/api";
import { isAiLabelled } from "@atelier/contracts";
import type { Artwork } from "@/types";
import { FilterSelect } from "@/components/ui/filter-select";

const STATUS_OPTIONS = ["all", "pending", "verified", "rejected", "ai"] as const;
type StatusOption = (typeof STATUS_OPTIONS)[number];
const PAGE_SIZE = 25;

function isStatusOption(value: string | null): value is StatusOption {
  return value !== null && (STATUS_OPTIONS as readonly string[]).includes(value);
}

/** One compact line (about 56 px) per artwork: the whole list fits a screen or two; the details open in a popup. */
function ArtworkLine({ artwork, onOpen }: { artwork: Artwork; onOpen: () => void }) {
  return (
    <li>
      <button
        type="button"
        onClick={onOpen}
        className="focus-ring grid w-full grid-cols-[40px_minmax(0,1fr)_auto] items-center gap-3 border-b border-border px-4 py-2.5 text-left transition-colors hover:bg-muted/40 sm:grid-cols-[44px_minmax(0,2fr)_minmax(0,1.2fr)_minmax(0,.8fr)_110px] sm:gap-4"
      >
        <div className="relative size-10 overflow-hidden rounded bg-muted">
          <ArtworkImage src={artwork.imageUrl} alt={artwork.title} fill sizes="40px" className="object-cover" />
        </div>
        <div className="min-w-0">
          <p className="truncate text-body-sm font-medium text-foreground">{artwork.title}</p>
          <p className="truncate text-caption text-muted-foreground">{artwork.artist}</p>
        </div>
        <p className="hidden truncate text-caption text-muted-foreground sm:block">{artwork.medium || "—"}</p>
        <p className="text-right text-body-sm text-foreground">{isAiLabelled(artwork) ? "AI · view only" : formatPrice(artwork.price, artwork.currency)}</p>
        <Badge variant={statusVariant(artwork.verificationStatus)} className="hidden justify-center capitalize sm:inline-flex">
          {artwork.verificationStatus}
        </Badge>
      </button>
    </li>
  );
}

function AdminArtworksView() {
  const searchParams = useSearchParams();
  const initialStatus = isStatusOption(searchParams.get("status")) ? (searchParams.get("status") as StatusOption) : "all";
  const [status, setStatus] = React.useState<StatusOption>(initialStatus);
  const [search, setSearch] = React.useState("");
  const [page, setPage] = React.useState(1);
  const [openId, setOpenId] = React.useState<string | null>(null);

  const query = new URLSearchParams({ page: String(page), limit: String(PAGE_SIZE) });
  // "AI made" is not a review state: it goes as its own parameter.
  if (status === "ai") query.set("ai", "yes");
  else if (status !== "all") query.set("status", status);
  if (search.trim()) query.set("q", search.trim());

  const { data, loading, error, refresh } = useApiResource<{ items: Artwork[]; total: number }>(`/api/admin/artworks?${query.toString()}`);
  const artworks = data?.items ?? [];
  const total = data?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const open = artworks.find((artwork) => artwork.id === openId) ?? null;

  function changeStatus(next: StatusOption) {
    setStatus(next);
    setPage(1);
  }

  async function review(artwork: Artwork, next: "verified" | "rejected", note?: string) {
    await apiFetch(`/api/admin/artworks/${encodeURIComponent(artwork.id)}/review`, { method: "POST", body: JSON.stringify({ status: next, note }) });
    setOpenId(null);
    refresh();
  }

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <AdminPageTitle>Artworks</AdminPageTitle>
          <p className="text-body-sm text-muted-foreground">{total} artwork{total === 1 ? "" : "s"}{status !== "all" ? ` · ${status === "ai" ? "AI made" : status}` : ""} · select one for details</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Input
            value={search}
            onChange={(event) => { setSearch(event.target.value); setPage(1); }}
            placeholder="Search by title…"
            aria-label="Search artworks by title"
            className="h-10 w-48 rounded-full"
          />
          <FilterSelect
            compact
            capitalize
            ariaLabel="Filter by status"
            value={status}
            options={STATUS_OPTIONS.map((option) => ({ value: option, label: option === "all" ? "All statuses" : option === "ai" ? "AI made" : option }))}
            onChange={changeStatus}
          />
        </div>
      </div>

      <AdminScroll resetKey={page} className={`mt-4 ${LIST_PANEL}`}>
        {loading ? (
          <div className="flex flex-col gap-1.5">
            {Array.from({ length: 8 }, (_, i) => <Skeleton key={i} className="h-14 w-full rounded-md" />)}
          </div>
        ) : error ? (
          <EmptyState
            icon={AlertTriangle}
            title="Couldn't load artworks"
            description={error}
            action={<Button variant="outline" onClick={refresh}>Retry</Button>}
          />
        ) : artworks.length === 0 ? (
          <EmptyState icon={ImageOff} title="No artworks" description="No artworks match this filter." />
        ) : (
          <>
            <AdminListHeader className="sm:grid sm:grid-cols-[44px_minmax(0,2fr)_minmax(0,1.2fr)_minmax(0,.8fr)_110px]" labels={[[""], ["Artwork"], ["Medium"], ["Price", "right"], ["Status"]]} />
            <ul>
              {artworks.map((artwork) => (
                <ArtworkLine key={artwork.id} artwork={artwork} onOpen={() => setOpenId(artwork.id)} />
              ))}
            </ul>
          </>
        )}
      </AdminScroll>

      {!loading && !error && totalPages > 1 ? (
        <div className="mt-3 flex shrink-0 items-center justify-center gap-3">
          <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
            Previous
          </Button>
          <span className="text-caption text-muted-foreground">
            Page {page} of {totalPages}
          </span>
          <Button variant="outline" size="sm" disabled={page >= totalPages} onClick={() => setPage((p) => p + 1)}>
            Next
          </Button>
        </div>
      ) : null}

      <AdminArtworkModal
        artwork={open}
        open={open !== null}
        onOpenChange={(next) => { if (!next) setOpenId(null); }}
        review={open ? { onApprove: () => review(open, "verified"), onReject: (reason) => review(open, "rejected", reason) } : undefined}
        onChanged={refresh}
      />
    </>
  );
}

export default function AdminArtworksPage() {
  return (
    <AdminFitPage>
      <RequireRole role="admin">
        <Suspense fallback={null}>
          <AdminArtworksView />
        </Suspense>
      </RequireRole>
    </AdminFitPage>
  );
}
