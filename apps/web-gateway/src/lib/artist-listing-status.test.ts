import { expect, it } from "vitest";
import { LISTING_STATUS_OPTIONS, listingStatusQuery } from "./artist-listing-status";

it("offers All plus the three verification statuses, then AI made", () => {
  expect(LISTING_STATUS_OPTIONS.map((o) => o.value)).toEqual(["all", "pending", "verified", "rejected", "ai"]);
  expect(LISTING_STATUS_OPTIONS.map((o) => o.label)).toEqual(["All statuses", "Pending", "Verified", "Rejected", "AI made"]);
});

it("sends no status for All and the status itself otherwise", () => {
  expect(listingStatusQuery("all")).toBeUndefined();
  expect(listingStatusQuery("ai")).toBeUndefined();
  expect(listingStatusQuery("pending")).toBe("pending");
  expect(listingStatusQuery("rejected")).toBe("rejected");
});
