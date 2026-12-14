import type { Metadata } from "next";
import { PageContainer } from "@/components/layout/PageContainer";
import { DualViewToggle } from "@/components/discovery/DualViewToggle";
import { FilterableArtworks } from "@/components/discovery/FilterableArtworks";
import { loadArtworkFilterOptions } from "@/lib/artwork-filter-options";
import { searchCatalogArtworks } from "@/lib/gateway/clients/artwork.client";
import { catalogSearchFor, queryFromParams, searchString, toPageNumber } from "@/lib/artwork-filters";
import { MoodSwitchBar } from "@/components/discovery/MoodSwitchBar";
import { MOODS } from "@atelier/contracts";
import Link from "next/link";
import { Button } from "@/components/ui/button";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Artworks",
  description:
    "Browse original and limited-edition artworks filtered by style, colour, size, price, orientation, edition, and availability.",
};

interface ArtworksPageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

function firstValue(value: string | string[] | undefined): string | undefined {
  const raw = Array.isArray(value) ? value[0] : value;
  const trimmed = raw?.trim();
  return trimmed ? trimmed : undefined;
}

export default async function ArtworksPage({ searchParams }: ArtworksPageProps) {
  const params = await searchParams;
  const query = queryFromParams((name) => firstValue(params[name]));
  const page = toPageNumber(query.page);
  const mood = MOODS.find((entry) => entry.slug === query.mood?.toLowerCase());

  let unavailable = false;
  const [allResult, filteredResult] = await Promise.allSettled([
    // Unfiltered catalog backs the dropdown option lists — filtering must
    // not shrink the universe of choices out from under the user. Deliberately
    // NOT paginated: it needs every distinct style/color across the whole
    // catalog. Cached for a few minutes, see loadArtworkFilterOptions.
    loadArtworkFilterOptions(async () => (await searchCatalogArtworks()).items),
    searchCatalogArtworks(catalogSearchFor(query, page)),
  ]);

  const filterOptions = allResult.status === "fulfilled" ? allResult.value : { styleOptions: [], colorOptions: [] };
  const filteredResponse = filteredResult.status === "fulfilled" ? filteredResult.value : undefined;
  const filtered = filteredResponse?.items ?? [];
  const totalPages = filteredResponse?.totalPages ?? 1;
  // A stale page number (e.g. a filter change shrank the result set out
  // from under a deep page) still returns 200 with an empty items array —
  // clamp what's shown to the reader instead of silently rendering nothing.
  const currentPage = Math.min(page, totalPages);
  if (allResult.status === "rejected" || filteredResult.status === "rejected") unavailable = true;

  return (
    <PageContainer className="py-10">
      {/* the title and the glass toggle reveal as two leaves (a revealing row would keep the toggle from frosting until it settles) */}
      <div data-reveal-stagger="" className="flex flex-col gap-2 md:flex-row md:items-end md:justify-between">
        <div>
          <h1 className="font-display text-h1 text-foreground">
            {mood ? `${mood.label} artworks` : "Artworks"}
          </h1>
          {mood ? <p className="mt-2 text-body-lg text-muted-foreground">{mood.description}. Narrow it down by size, colour or price.</p> : null}
        </div>
        <div data-reveal-stagger="" className="flex items-center gap-3">
          <DualViewToggle />
        </div>
      </div>

      {mood ? (
        <div className="mt-6 flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <MoodSwitchBar query={query} current={mood.slug} />
          <Button asChild variant="outline" size="sm" className="shrink-0 self-start md:self-auto">
            <Link href="/rooms">See it in your room</Link>
          </Button>
        </div>
      ) : null}

      <div className="mt-8">
        {/* a real navigation (link, reload, shared URL) remounts the grid with what the server just searched; filter clicks never get here */}
        <FilterableArtworks
          key={`${searchString(query)}|${unavailable}`}
          results={filtered}
          styleOptions={filterOptions.styleOptions}
          colorOptions={filterOptions.colorOptions}
          query={query}
          unavailable={unavailable}
          totalResults={filteredResponse?.total ?? filtered.length}
          currentPage={currentPage}
          totalPages={totalPages}
        />
      </div>
    </PageContainer>
  );
}
