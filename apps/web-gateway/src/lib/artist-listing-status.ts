export type ListingStatusFilter = "all" | "pending" | "verified" | "rejected" | "ai";

/** The status filter on the artist's listings (review states, in the order an artist cares about them). */
export const LISTING_STATUS_OPTIONS: { value: ListingStatusFilter; label: string }[] = [
  { value: "all", label: "All statuses" },
  { value: "pending", label: "Pending" },
  { value: "verified", label: "Verified" },
  { value: "rejected", label: "Rejected" },
  { value: "ai", label: "AI made" },
];

/** What the API takes: no status for "All" or "AI made" (not a review state: it is sent as ai=yes). */
export const listingStatusQuery = (status: ListingStatusFilter) => (status === "all" || status === "ai" ? undefined : status);
