export type ListingStatusFilter = "all" | "pending" | "verified" | "rejected";

/** The status filter on the artist's listings (review states, in the order an artist cares about them). */
export const LISTING_STATUS_OPTIONS: { value: ListingStatusFilter; label: string }[] = [
  { value: "all", label: "All statuses" },
  { value: "pending", label: "Pending" },
  { value: "verified", label: "Verified" },
  { value: "rejected", label: "Rejected" },
];

/** What the API takes: no status at all for "All". */
export const listingStatusQuery = (status: ListingStatusFilter) => (status === "all" ? undefined : status);
