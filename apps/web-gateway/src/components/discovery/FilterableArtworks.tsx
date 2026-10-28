"use client";

import * as React from "react";
import { useRouter, useSearchParams, usePathname } from "next/navigation";
import { ChevronLeft, ChevronRight, SearchX, SlidersHorizontal, WifiOff } from "lucide-react";
import type { Artwork, ArtworkOrientation } from "@/types";
import { SearchInput } from "@/components/discovery/SearchInput";
import { ArtworkGrid } from "@/components/artwork/ArtworkGrid";
import { EmptyState } from "@/components/ui/empty-state";
import { Button } from "@/components/ui/button";
import { Sheet, SheetClose, SheetContent, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { ActiveFilterChips, ArtworkFilterPanel } from "@/components/discovery/ArtworkFilterPanel";
import { cn } from "@/lib/utils";
import { useExploreLinks } from "@/lib/client/explore";
import { ORIENTATION_OPTIONS, activeFilterChips, type ArtworkFilterQuery, type FilterOption } from "@/lib/artwork-filters";

export type { ArtworkFilterQuery };

const ELLIPSIS = "…" as const;
type PageToken = number | typeof ELLIPSIS;

/** First page, last page, current ± 1 sibling, "…" for any gap in between. */
function getPageWindow(current: number, total: number): PageToken[] {
  if (total <= 7) return Array.from({ length: total }, (_, i) => i + 1);
  const tokens: PageToken[] = [1];
  const start = Math.max(2, current - 1);
  const end = Math.min(total - 1, current + 1);
  if (start > 2) tokens.push(ELLIPSIS);
  for (let page = start; page <= end; page++) tokens.push(page);
  if (end < total - 1) tokens.push(ELLIPSIS);
  tokens.push(total);
  return tokens;
}

interface FilterableArtworksProps {
  results: Artwork[];
  styleOptions: FilterOption[];
  colorOptions: FilterOption[];
  query: ArtworkFilterQuery;
  unavailable?: boolean;
  totalResults?: number;
  currentPage?: number;
  totalPages?: number;
}

export function FilterableArtworks({ results, styleOptions, colorOptions, query, unavailable, totalResults, currentPage = 1, totalPages = 1 }: FilterableArtworksProps) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [isPending, startTransition] = React.useTransition();
  const explore = useExploreLinks(results.map((a) => a.id));
  const touched = React.useRef(false); // set once the reader has used a filter or a page button

  function updateQuery(patch: Partial<ArtworkFilterQuery>, options: { resetPage?: boolean } = {}) {
    const params = new URLSearchParams(searchParams.toString());
    for (const [key, value] of Object.entries(patch)) {
      if (value) params.set(key, value);
      else params.delete(key);
    }
    // Any filter/search change narrows or widens the result set, so a page
    // number carried over from before would point at the wrong (or a now
    // out-of-range) slice — reset to page 1 whenever something other than
    // the page itself changes.
    if (options.resetPage ?? true) params.delete("page");
    touched.current = true;
    startTransition(() => {
      router.push(`${pathname}?${params.toString()}`, { scroll: false });
    });
  }

  function goToPage(target: number) {
    updateQuery({ page: target > 1 ? String(target) : undefined }, { resetPage: false });
  }

  // page is a position in the results, not a filter — being on page 2 alone
  // shouldn't surface "Clear all" when no actual filter is set.
  const active = Object.entries(query).some(([key, value]) => key !== "page" && Boolean(value));
  const filterCount = activeFilterChips(query).filter((chip) => chip.key !== "q").length;

  function clearAll() {
    touched.current = true;
    startTransition(() => {
      router.push(pathname, { scroll: false });
    });
  }

  if (unavailable) {
    return (
      <EmptyState
        icon={WifiOff}
        title="Artworks are unavailable right now"
        description="We couldn't reach the catalog. Please try again in a moment."
        action={
          <Button variant="outline" size="sm" onClick={() => router.refresh()}>
            Retry
          </Button>
        }
      />
    );
  }

  return (
    // search, filters, count, results and pages reveal one after another (components/stage/use-reveal.ts)
    <div data-reveal-stagger="" className="flex flex-col gap-6">
      <SearchInput
        id="search"
        className="max-w-xl"
        defaultValue={query.q ?? ""}
        onChange={(value) => updateQuery({ q: value })}
      />

      <div className="grid gap-8 lg:grid-cols-[16.5rem_minmax(0,1fr)] xl:grid-cols-[18rem_minmax(0,1fr)]">
        <aside aria-label="Filters" className="hidden lg:block">
          <div className="sticky top-24 max-h-[calc(100dvh-7rem)] overflow-y-auto overscroll-contain pr-3 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            <ArtworkFilterPanel query={query} styleOptions={styleOptions} colorOptions={colorOptions} onChange={(patch) => updateQuery(patch)} />
          </div>
        </aside>

        <div className="flex min-w-0 flex-col gap-6">
          <div className="lg:hidden">
            <Sheet>
              <SheetTrigger asChild>
                <Button variant="outline" className="min-h-11 rounded-full">
                  <SlidersHorizontal aria-hidden className="size-4" />
                  Filters{filterCount > 0 ? ` (${filterCount})` : ""}
                </Button>
              </SheetTrigger>
              <SheetContent side="left" className="w-[min(92vw,22rem)] gap-0 overflow-y-auto p-0">
                <div className="flex h-[76px] shrink-0 items-center justify-between border-b border-border px-5">
                  <SheetTitle>Filters</SheetTitle>
                </div>
                <div className="flex-1 overflow-y-auto px-5">
                  <ArtworkFilterPanel query={query} styleOptions={styleOptions} colorOptions={colorOptions} onChange={(patch) => updateQuery(patch)} />
                </div>
                <div className="flex items-center gap-3 border-t border-border bg-background px-5 py-4">
                  {active ? (
                    <Button variant="ghost" className="min-h-11" onClick={clearAll} disabled={isPending}>
                      Clear all
                    </Button>
                  ) : null}
                  <SheetClose asChild>
                    <Button className="min-h-11 flex-1">Show {totalResults ?? results.length} {(totalResults ?? results.length) === 1 ? "work" : "works"}</Button>
                  </SheetClose>
                </div>
              </SheetContent>
            </Sheet>
          </div>

          <ActiveFilterChips query={query} onChange={(patch) => updateQuery(patch)} onClear={clearAll} />

          <div className="flex items-center justify-between border-t border-border pt-4 text-caption text-muted-foreground">
            <span>
              {totalResults ?? results.length} {(totalResults ?? results.length) === 1 ? "work" : "works"}
              {totalPages > 1 ? ` · page ${currentPage} of ${totalPages}` : ""}
            </span>
          </div>

      {/* the old results stay (dimmed) until the new ones arrive: no skeleton, so the page keeps its height and the sidebar its place */}
      <div className={cn(isPending && "opacity-60 transition-opacity")} aria-busy={isPending} data-no-reveal={touched.current ? "" : undefined}>
        {results.length > 0 ? (
          <ArtworkGrid artworks={results} columns={3} explore={explore} />
        ) : (
          <EmptyState
            icon={SearchX}
            title="No works found"
            description="Nothing matches the current filters. Try clearing a filter or searching for something else."
            action={
              <Button variant="outline" size="sm" onClick={clearAll}>
                Clear filters
              </Button>
            }
          />
        )}
      </div>

      {totalPages > 1 ? (
        <nav aria-label="Artwork catalog pages" className="flex items-center justify-center gap-2">
          <Button
            variant="outline"
            size="icon"
            className="size-10 rounded-full"
            aria-label="Previous page"
            disabled={currentPage <= 1 || isPending}
            onClick={() => goToPage(currentPage - 1)}
          >
            <ChevronLeft />
          </Button>
          {getPageWindow(currentPage, totalPages).map((token, index) =>
            token === ELLIPSIS ? (
              <span key={`ellipsis-${index}`} className="px-1 text-body-sm text-muted-foreground">
                {ELLIPSIS}
              </span>
            ) : (
              <button
                key={token}
                type="button"
                aria-label={`Page ${token}`}
                aria-current={token === currentPage ? "page" : undefined}
                disabled={isPending}
                onClick={() => goToPage(token)}
                className={cn(
                  "focus-ring flex size-10 shrink-0 items-center justify-center rounded-full text-body-sm font-medium transition-colors duration-normal disabled:pointer-events-none disabled:opacity-50",
                  token === currentPage
                    ? "border border-foreground text-foreground"
                    : "text-muted-foreground hover:bg-muted",
                )}
              >
                {token}
              </button>
            ),
          )}
          <Button
            variant="outline"
            size="icon"
            className="size-10 rounded-full"
            aria-label="Next page"
            disabled={currentPage >= totalPages || isPending}
            onClick={() => goToPage(currentPage + 1)}
          >
            <ChevronRight />
          </Button>
        </nav>
      ) : null}
        </div>
      </div>
    </div>
  );
}

export function orientationLabel(orientation: ArtworkOrientation): string {
  return ORIENTATION_OPTIONS.find((o) => o.value === orientation)?.label ?? orientation;
}
