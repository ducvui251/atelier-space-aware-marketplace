import { NextResponse, type NextRequest } from "next/server";
import { catalogSearchFor, queryFromParams, toPageNumber } from "@/lib/artwork-filters";
import { searchCatalogArtworks } from "@/lib/gateway/clients/artwork.client";

/**
 * Public. One page of works for the artworks filters, the same search the /artworks page makes on a full load, so the grid can swap
 * its results in place (no navigation, no scroll jump) when a filter is ticked.
 */
export async function GET(request: NextRequest) {
  const query = queryFromParams((name) => request.nextUrl.searchParams.get(name));
  const page = toPageNumber(query.page);
  try {
    const result = await searchCatalogArtworks(catalogSearchFor(query, page));
    const totalPages = result.totalPages ?? 1;
    return NextResponse.json(
      { items: result.items, total: result.total ?? result.items.length, page: Math.min(page, totalPages), totalPages },
      { headers: { "cache-control": "no-store" } },
    );
  } catch {
    return NextResponse.json({ error: "The catalog is unavailable right now" }, { status: 503, headers: { "cache-control": "no-store" } });
  }
}
