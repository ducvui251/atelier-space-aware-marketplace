import type { Metadata } from "next";
import { PageContainer } from "@/components/layout/PageContainer";
import { DualViewToggle } from "@/components/discovery/DualViewToggle";
import { FilterableArtworks } from "@/components/discovery/FilterableArtworks";
import { loadArtworkFilterOptions } from "@/lib/artwork-filter-options";
import { searchCatalogArtworks } from "@/lib/gateway/clients/artwork.client";
import { ARTWORKS_PAGE_SIZE, priceRangesParam, type ArtworkFilterQuery } from "@/lib/artwork-filters";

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

function toQuery(searchParams: Record<string, string | string[] | undefined>): ArtworkFilterQuery {
  return {
    q: firstValue(searchParams.q),
    style: firstValue(searchParams.style),
    color: firstValue(searchParams.color),
    orientation: firstValue(searchParams.orientation),
    edition: firstValue(searchParams.edition),
    availability: firstValue(searchParams.availability),
    size: firstValue(searchParams.size),
    price: firstValue(searchParams.price),
    priceMin: firstValue(searchParams.priceMin),
    priceMax: firstValue(searchParams.priceMax),
    exhibition: firstValue(searchParams.exhibition),
    page: firstValue(searchParams.page),
  };
}

function toPageNumber(value: string | undefined): number {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : 1;
}

export default async function ArtworksPage({ searchParams }: ArtworksPageProps) {
  const params = await searchParams;
  const query = toQuery(params);
  const page = toPageNumber(query.page);

  let unavailable = false;
  const [allResult, filteredResult] = await Promise.allSettled([
    // Unfiltered catalog backs the dropdown option lists — filtering must
    // not shrink the universe of choices out from under the user. Deliberately
    // NOT paginated: it needs every distinct style/color across the whole
    // catalog. Cached for a few minutes, see loadArtworkFilterOptions.
    loadArtworkFilterOptions(async () => (await searchCatalogArtworks()).items),
    searchCatalogArtworks({
      q: query.q,
      style: query.style,
      color: query.color,
      orientation: query.orientation,
      edition: query.edition,
      availability: query.availability,
      size: query.size,
      priceRanges: priceRangesParam(query),
      page,
      limit: ARTWORKS_PAGE_SIZE,
      exploreFirst: "true",
      inExhibition: query.exhibition === "yes" ? "true" : undefined,
    }),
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
            Artworks
          </h1>
        </div>
        <div data-reveal-stagger="" className="flex items-center gap-3">
          <DualViewToggle />
        </div>
      </div>

      <div className="mt-8">
        <FilterableArtworks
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
