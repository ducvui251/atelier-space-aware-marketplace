"use client";

import * as React from "react";
import { useRouter, usePathname } from "next/navigation";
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
import { ARTWORK_TABS, ORIENTATION_OPTIONS, activeFilterChips, queryFromParams, searchString, toPageNumber, type ArtworkFilterQuery, type FilterOption } from "@/lib/artwork-filters";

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

export function FilterableArtworks({ results: initialResults, styleOptions, colorOptions, query: initialQuery, unavailable, totalResults: initialTotal, currentPage: initialPage = 1, totalPages: initialPages = 1 }: FilterableArtworksProps) {
  const router = useRouter();
  const pathname = usePathname();
  // The server renders the first page of results. After that the grid keeps its own state and swaps results in place: ticking a
  // filter changes the URL with history.pushState and fetches /api/artworks/search, with no Next navigation, so nothing re-renders
  // above the grid and the page keeps its scroll position (a Next navigation scrolls to the top of the page segment).
  const [query, setQuery] = React.useState(initialQuery);
  const [found, setFound] = React.useState({ results: initialResults, total: initialTotal ?? initialResults.length, page: initialPage, pages: initialPages });
  const [pending, setPending] = React.useState(false);
  const [searchError, setSearchError] = React.useState(false);
  const [searchEpoch, setSearchEpoch] = React.useState(0); // bumps on back/forward so the search box shows the restored text
  const explore = useExploreLinks(found.results.map((a) => a.id));
  const touched = React.useRef(false); // set once the reader has used a filter or a page button
  const request = React.useRef<AbortController | null>(null);
  const resultsTop = React.useRef<HTMLDivElement>(null);
  const scrollToResults = React.useRef(false); // a page button was used: open the new page at its first row once it has arrived

  /** Fetches the results for a query; only the latest request may show its answer. */
  async function search(next: ArtworkFilterQuery) {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setPending(true);
    setSearchError(false);
    try {
      const response = await fetch(`/api/artworks/search${searchString(next)}`, { signal: controller.signal, cache: "no-store" });
      if (!response.ok) throw new Error(String(response.status));
      const data = (await response.json()) as { items: Artwork[]; total: number; page: number; totalPages: number };
      setFound({ results: data.items, total: data.total, page: data.page, pages: data.totalPages });
      setPending(false);
      if (scrollToResults.current) {
        scrollToResults.current = false;
        requestAnimationFrame(() => resultsTop.current?.scrollIntoView({ behavior: "smooth", block: "start" }));
      }
      // A page past the end shows the last one: say so in the address too.
      if (data.page !== toPageNumber(next.page)) window.history.replaceState(null, "", `${window.location.pathname}${searchString({ ...next, page: String(data.page) })}`);
    } catch {
      if (controller.signal.aborted) return;
      setPending(false);
      setSearchError(true);
    }
  }

  function go(next: ArtworkFilterQuery) {
    if (searchString(next) === searchString(query)) return;
    touched.current = true;
    // Typing in the search box rewrites the current history entry instead of adding one per pause.
    const onlySearchText = searchString({ ...next, q: undefined }) === searchString({ ...query, q: undefined });
    window.history[onlySearchText ? "replaceState" : "pushState"](null, "", `${pathname}${searchString(next)}`);
    setQuery(next);
    void search(next);
  }

  function updateQuery(patch: Partial<ArtworkFilterQuery>, options: { resetPage?: boolean } = {}) {
    const next: ArtworkFilterQuery = { ...query };
    for (const [key, value] of Object.entries(patch) as [keyof ArtworkFilterQuery, string | undefined][]) {
      if (value) next[key] = value;
      else delete next[key];
    }
    // Any filter/search change narrows or widens the result set, so a page
    // number carried over from before would point at the wrong (or a now
    // out-of-range) slice - reset to page 1 whenever something other than
    // the page itself changes.
    if (options.resetPage ?? true) delete next.page;
    go(next);
  }

  function goToPage(target: number) {
    scrollToResults.current = true;
    updateQuery({ page: target > 1 ? String(target) : undefined }, { resetPage: false });
  }

  // Back and forward walk through the filter states we pushed ourselves; the server is not asked again.
  React.useEffect(() => {
    const onPop = () => {
      const next = queryFromParams((name) => new URLSearchParams(window.location.search).get(name));
      setQuery(next);
      setSearchEpoch((n) => n + 1);
      void search(next);
    };
    window.addEventListener("popstate", onPop);
    return () => {
      window.removeEventListener("popstate", onPop);
      request.current?.abort();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- search only uses setters and refs
  }, []);

  // page is a position in the results, not a filter: being on page 2 alone
  // should not surface "Clear all" when no actual filter is set.
  // The tab (kind) is not a filter either: it is which half of the catalog you are in.
  const active = Object.entries(query).some(([key, value]) => key !== "page" && key !== "kind" && Boolean(value));
  const inAiTab = query.kind === "ai";
  const filterCount = activeFilterChips(query).filter((chip) => chip.key !== "q").length;

  function clearAll() {
    go(query.kind ? { kind: query.kind } : {});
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
      <div role="group" aria-label="Kind of artwork" className="inline-flex w-fit items-center rounded-full border border-border bg-surface p-1">
        {ARTWORK_TABS.map((tab) => {
          const selected = (query.kind === "ai" ? "ai" : undefined) === tab.kind;
          return (
            <button
              key={tab.label}
              type="button"
              aria-pressed={selected}
              disabled={pending}
              onClick={() => updateQuery({ kind: tab.kind })}
              className={cn(
                "focus-ring inline-flex min-h-9 items-center rounded-full px-4 py-1.5 text-label transition-colors",
                selected ? "bg-foreground text-inverse" : "text-muted-foreground hover:text-foreground",
              )}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      <SearchInput
        id="search"
        className="max-w-xl"
        key={searchEpoch}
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
                    <Button variant="ghost" className="min-h-11" onClick={clearAll} disabled={pending}>
                      Clear all
                    </Button>
                  ) : null}
                  <SheetClose asChild>
                    <Button className="min-h-11 flex-1">Show {found.total} {found.total === 1 ? "work" : "works"}</Button>
                  </SheetClose>
                </div>
              </SheetContent>
            </Sheet>
          </div>

          <ActiveFilterChips query={query} onChange={(patch) => updateQuery(patch)} onClear={clearAll} />

          <div className="flex items-center justify-between border-t border-border pt-4 text-caption text-muted-foreground">
            <span>
              {found.total} {found.total === 1 ? "work" : "works"}
              {found.pages > 1 ? ` · page ${found.page} of ${found.pages}` : ""}
            </span>
          </div>

      {/* the old results stay (dimmed) until the new ones arrive: no skeleton, so the page keeps its height and the sidebar its place */}
      {searchError ? (
        <p role="alert" className="flex flex-wrap items-center gap-3 rounded-md border border-destructive bg-destructive-soft px-4 py-3 text-body-sm text-destructive-foreground">
          Could not update the results.
          <button type="button" onClick={() => void search(query)} className="focus-ring min-h-11 rounded-sm underline underline-offset-2">Try again</button>
        </p>
      ) : null}
      <div ref={resultsTop} className={cn("scroll-mt-24", pending && "opacity-60 transition-opacity")} aria-busy={pending} data-no-reveal={touched.current ? "" : undefined}>
        {found.results.length > 0 ? (
          <ArtworkGrid artworks={found.results} columns={3} explore={explore} />
        ) : (
          <EmptyState
            icon={SearchX}
            title="No works found"
            description={
              inAiTab && !active
                ? "No works made with AI yet. Browse the Original works tab, or visit the AI exhibitions."
                : "Nothing matches the current filters. Try clearing a filter or searching for something else."
            }
            action={
              <Button variant="outline" size="sm" onClick={clearAll}>
                Clear filters
              </Button>
            }
          />
        )}
      </div>

      {found.pages > 1 ? (
        <nav aria-label="Artwork catalog pages" className="flex items-center justify-center gap-2">
          <Button
            variant="outline"
            size="icon"
            className="size-10 rounded-full"
            aria-label="Previous page"
            disabled={found.page <= 1 || pending}
            onClick={() => goToPage(found.page - 1)}
          >
            <ChevronLeft />
          </Button>
          {getPageWindow(found.page, found.pages).map((token, index) =>
            token === ELLIPSIS ? (
              <span key={`ellipsis-${index}`} className="px-1 text-body-sm text-muted-foreground">
                {ELLIPSIS}
              </span>
            ) : (
              <button
                key={token}
                type="button"
                aria-label={`Page ${token}`}
                aria-current={token === found.page ? "page" : undefined}
                disabled={pending}
                onClick={() => goToPage(token)}
                className={cn(
                  "focus-ring flex size-10 shrink-0 items-center justify-center rounded-full text-body-sm font-medium transition-colors duration-normal disabled:pointer-events-none disabled:opacity-50",
                  token === found.page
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
            disabled={found.page >= found.pages || pending}
            onClick={() => goToPage(found.page + 1)}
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
