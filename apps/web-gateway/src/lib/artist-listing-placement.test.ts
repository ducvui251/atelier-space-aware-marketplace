import { expect, it } from "vitest";
import { LISTING_PLACEMENT_OPTIONS, listingPlacementQuery } from "./artist-listing-placement";

it("offers all, in and not in an exhibition, in that order", () => {
  expect(LISTING_PLACEMENT_OPTIONS.map((o) => o.value)).toEqual(["all", "in", "out"]);
});

it("sends nothing for all works and the value otherwise", () => {
  expect(listingPlacementQuery("all")).toBeUndefined();
  expect(listingPlacementQuery("in")).toBe("in");
  expect(listingPlacementQuery("out")).toBe("out");
});
