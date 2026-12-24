"use client";

import { AdminPageTitle } from "@/components/admin/AdminPageTitle";
import * as React from "react";
import Link from "next/link";
import { ImageOff, Lock } from "lucide-react";
import { RejectedPanel } from "@/components/artist/RejectedPanel";
import { ListingsTable, listingsPerPage } from "@/components/artist/ListingsTable";
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { AdminFitPage } from "@/components/admin/AdminFit";
import { RequireRole } from "@/components/auth/RequireRole";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState } from "@/components/ui/empty-state";
import { Pagination } from "@/components/ui/pagination";
import { SearchInput } from "@/components/discovery/SearchInput";
import { FilterSelect } from "@/components/ui/filter-select";
import { LISTING_STATUS_OPTIONS, listingStatusQuery, type ListingStatusFilter } from "@/lib/artist-listing-status";
import { LISTING_PLACEMENT_OPTIONS, listingPlacementQuery, type ListingPlacementFilter } from "@/lib/artist-listing-placement";
import { useAuth, useApiResource } from "@/lib/client/hooks";
import type { ExhibitionRef } from "@/lib/server/artwork-exhibitions";
import type { Artwork, VerificationStatus } from "@/types";

function verificationVariant(status: VerificationStatus) {
  if (status === "verified") return "success" as const;
  if (status === "rejected") return "destructive" as const;
  return "warning" as const;
}

function verificationLabel(status: VerificationStatus) {
  if (status === "verified") return "Verified";
  if (status === "rejected") return "Rejected";
  return "Pending review";
}

function ListingsTableSkeleton() {
  return (
    <div className="rounded-lg border border-border bg-surface p-3" aria-busy="true" aria-label="Loading your listings">
      {[0, 1, 2, 3, 4, 5].map((i) => (
        <div key={i} className="flex items-center gap-3 border-b border-border p-3 last:border-b-0">
          <Skeleton className="size-10 shrink-0 rounded-md" />
          <Skeleton className="h-4 w-1/3" />
          <Skeleton className="ml-auto h-4 w-16" />
        </div>
      ))}
    </div>
  );
}

const SEARCH_DEBOUNCE_MS = 300;

function ArtistDashboard() {
  const { currentArtist } = useAuth();
  const hasArtist = currentArtist !== null;
  const listRef = React.useRef<HTMLDivElement>(null);
  const [pageSize, setPageSize] = React.useState(0);
  const [offset, setOffset] = React.useState(0);
  const page = Math.floor(offset / Math.max(1, pageSize)) + 1;
  const setPage = (next: number) => setOffset((next - 1) * pageSize);

  React.useLayoutEffect(() => {
    const list = listRef.current;
    if (!list) return;
    const measure = () => setPageSize(listingsPerPage(list.clientHeight));
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(list);
    return () => observer.disconnect();
  }, [hasArtist]);
  const [searchInput, setSearchInput] = React.useState("");
  const [search, setSearch] = React.useState("");
  const [status, setStatus] = React.useState<ListingStatusFilter>("all");
  const [placement, setPlacement] = React.useState<ListingPlacementFilter>("all");

  React.useEffect(() => {
    const timeout = setTimeout(() => {
      setSearch(searchInput);
      setOffset(0);
    }, SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timeout);
  }, [searchInput]);

  const query = new URLSearchParams({ page: String(page), limit: String(pageSize) });
  if (search) query.set("q", search);
  const statusQuery = listingStatusQuery(status);
  if (statusQuery) query.set("status", statusQuery);
  const placementQuery = listingPlacementQuery(placement);
  if (placementQuery) query.set("placement", placementQuery);
  if (status === "ai") query.set("ai", "yes");
  const { data, loading, error, refresh } = useApiResource<{ items: Artwork[]; total: number; exhibitionsByArtwork?: Record<string, ExhibitionRef[]> }>(pageSize ? `/api/artist/artworks?${query.toString()}` : null);
  const listings = data?.items.slice(0, pageSize) ?? [];
  const total = data?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / Math.max(1, pageSize)));
  const currentPage = Math.min(page, totalPages);
  if (!currentArtist) return null;
  const isVerified = currentArtist.verificationStatus === "verified";

  function renderFilters(searchId: string) {
    return (
      <>
          <div className="max-w-xl basis-full sm:min-w-[220px] sm:flex-1">
            <SearchInput
              id={searchId}
              placeholder="Search your listings by title…"
              ariaLabel="Search your listings"
              defaultValue={searchInput}
              onChange={setSearchInput}
            />
          </div>
          <FilterSelect
            label="Status"
            eyebrow
            value={status}
            options={LISTING_STATUS_OPTIONS}
            onChange={(next) => {
              setStatus(next);
              setPage(1);
            }}
          />
          <FilterSelect
            label="Exhibition"
            eyebrow
            value={placement}
            options={LISTING_PLACEMENT_OPTIONS}
            onChange={(next) => {
              setPlacement(next);
              setPage(1);
            }}
          />
      </>
    );
  }

  return (
    <>
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-4">
        <div className="min-w-0">
          <AdminPageTitle>Your listings</AdminPageTitle>
          <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-body-sm text-muted-foreground">
            <span className="truncate">{currentArtist.displayName}</span>
            <Badge variant={verificationVariant(currentArtist.verificationStatus)}>{verificationLabel(currentArtist.verificationStatus)}</Badge>
            {isVerified && !loading && !error ? <span>{total} work{total === 1 ? "" : "s"}</span> : null}
          </p>
        </div>
        {isVerified ? (
          <div className="flex flex-wrap items-center gap-2">
            <Sheet>
              <SheetTrigger asChild>
                <Button variant="outline" className="md:[@media(min-height:520px)]:hidden">Filters</Button>
              </SheetTrigger>
              <SheetContent side="bottom" className="max-h-dvh overflow-y-auto" aria-describedby={undefined}>
                <SheetTitle>Listing filters</SheetTitle>
                <div className="flex flex-wrap items-end gap-3">
                  {renderFilters("artist-artwork-search-compact")}
                </div>
              </SheetContent>
            </Sheet>
            <Button asChild>
              <Link href="/artist/artworks/new">+ New listing</Link>
            </Button>
          </div>
        ) : (
          <Button disabled title="Your artist profile must be verified first">
            <Lock className="size-3.5" /> New listing
          </Button>
        )}
      </div>

      {currentArtist.verificationStatus === "rejected" ? <RejectedPanel artist={currentArtist} /> : null}

      {!isVerified && currentArtist.verificationStatus !== "rejected" ? (
        <p role="status" className="mt-6 rounded-md border border-border bg-muted px-4 py-3 text-body-sm text-muted-foreground">
          Your artist profile is {verificationLabel(currentArtist.verificationStatus).toLowerCase()}. Until an admin verifies your
          profile, you can only update your account info — exhibitions, analytics, orders, and listing artwork stay locked.
        </p>
      ) : null}

      {isVerified ? (
        <div className="mt-3 hidden shrink-0 flex-wrap items-end gap-4 md:[@media(min-height:520px)]:flex">
          {renderFilters("artist-artwork-search")}
        </div>
      ) : null}

      <div ref={listRef} className="mt-3 min-h-0 flex-1 overflow-clip">
      {loading ? (
        <div>
          <ListingsTableSkeleton />
        </div>
      ) : error ? (
        <div className="flex items-center justify-between gap-3 rounded-md border border-destructive bg-destructive-soft px-4 py-3 text-body-sm text-destructive-foreground">
          <span>Couldn&apos;t load your listings: {error}</span>
          <Button size="sm" variant="outline" onClick={refresh}>
            Retry
          </Button>
        </div>
      ) : listings.length === 0 ? (
        <div>
          {search || statusQuery || placementQuery || status === "ai" ? (
            <EmptyState
              icon={ImageOff}
              title="No listings match"
              description="Nothing matches this search or these filters. Clear the search box and set the filters back to All."
            />
          ) : (
            <EmptyState
              icon={ImageOff}
              title="No listings yet"
              description="Create your first listing to get started."
              action={
                isVerified ? (
                  <Button asChild>
                    <Link href="/artist/artworks/new">+ New listing</Link>
                  </Button>
                ) : undefined
              }
            />
          )}
        </div>
      ) : (
        <ListingsTable items={listings} exhibitionsByArtwork={data?.exhibitionsByArtwork} onChanged={refresh} />
      )}
      </div>
      <div className="mt-2 flex h-16 shrink-0 flex-col justify-center gap-1">
        {!loading && !error && listings.length > 0 ? (
          <>
          <p className="text-center text-caption text-muted-foreground">
            Page {currentPage} of {totalPages} · {total} listing{total === 1 ? "" : "s"}
          </p>
          <Pagination currentPage={currentPage} totalPages={totalPages} onPageChange={setPage} label="Your listings pages" compactOnMobile />
          </>
        ) : null}
      </div>
    </>
  );
}

export default function ArtistPage() {
  return (
    <AdminFitPage className="max-sm:py-2">
      <RequireRole role="artist">
        <ArtistDashboard />
      </RequireRole>
    </AdminFitPage>
  );
}
