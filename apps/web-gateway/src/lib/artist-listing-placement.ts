export type ListingPlacementFilter = "all" | "in" | "out";

/** The exhibition filter on the artist's listings, next to the status filter. */
export const LISTING_PLACEMENT_OPTIONS: { value: ListingPlacementFilter; label: string }[] = [
  { value: "all", label: "All works" },
  { value: "in", label: "In an exhibition" },
  { value: "out", label: "Not in an exhibition" },
];

/** What the API takes: no placement at all for "All works". */
export const listingPlacementQuery = (placement: ListingPlacementFilter) => (placement === "all" ? undefined : placement);
