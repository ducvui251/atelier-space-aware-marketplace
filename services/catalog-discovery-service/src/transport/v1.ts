/** style, color, orientation, edition, availability and size each take one value or several separated by commas (any of them matches). */
export interface ArtworkSearchFilters {
  q?: string; style?: string; color?: string; orientation?: string; edition?: string; availability?: string;
  /** small, medium, large, xl: by a work's longest side. */
  size?: string;
  /** "min-max" pairs separated by commas, either end may be empty (open). Alternatives of each other. */
  priceRanges?: string;
  minPrice?: number; maxPrice?: number;
  /** "human" = Original works, "ai" = Made with AI; omitted = both. */
  kind?: "human" | "ai";
  /** A mood slug: applied after these filters by the route (see getMoodArtworkIds), not by searchArtworks. */
  mood?: string;
}
