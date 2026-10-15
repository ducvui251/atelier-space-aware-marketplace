export const ARTIST_ARTWORK_DEFAULT_PAGE_SIZE = 24;
export const ARTIST_ARTWORK_MAX_PAGE_SIZE = 60;
export const ARTIST_ARTWORK_ORDER_BY = "a.created_at desc, a.id desc";

export interface ArtistArtworkPaginationInput {
  page?: number;
  limit?: number;
}

export interface ArtistArtworkPaginationMetadata {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
  hasPreviousPage: boolean;
  hasNextPage: boolean;
}

export function normalizeArtistArtworkPagination(input: ArtistArtworkPaginationInput): { page: number; limit: number } | null {
  if (input.page === undefined && input.limit === undefined) return null;
  return {
    page: Math.max(1, Math.floor(input.page ?? 1)),
    limit: Math.min(ARTIST_ARTWORK_MAX_PAGE_SIZE, Math.max(1, Math.floor(input.limit ?? ARTIST_ARTWORK_DEFAULT_PAGE_SIZE))),
  };
}

export function buildArtistArtworkPagination(
  requestedPage: number,
  limit: number,
  total: number,
): ArtistArtworkPaginationMetadata {
  const totalPages = Math.max(1, Math.ceil(total / limit));
  const page = Math.min(requestedPage, totalPages);
  return {
    page,
    limit,
    total,
    totalPages,
    hasPreviousPage: page > 1,
    hasNextPage: page < totalPages,
  };
}
