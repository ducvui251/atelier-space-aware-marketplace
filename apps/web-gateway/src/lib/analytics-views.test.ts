import { expect, it } from "vitest";
import { rowViews, viewsDialogDescription } from "./analytics-views";

const a = "00000000-0000-4000-8000-000000000001";
const b = "00000000-0000-4000-8000-000000000002";

it("an artwork in the shown list reports its views", () => {
  expect(rowViews({ items: [{ artworkId: a, views: 7 }], viewedArtworks: 1 }, a)).toBe(7);
});

it("an artwork outside a complete list was not viewed (0); outside a capped list it is unknown (null)", () => {
  expect(rowViews({ items: [{ artworkId: a, views: 7 }], viewedArtworks: 1 }, b)).toBe(0);
  expect(rowViews({ items: [{ artworkId: a, views: 7 }], viewedArtworks: 120 }, b)).toBeNull();
});

it("with no view data at all every row is unknown", () => {
  expect(rowViews(null, a)).toBeNull();
});

it("the dialog says it shows the most recent works only when the list is capped", () => {
  expect(viewsDialogDescription(3, 3)).toBe("3 artworks viewed · select one to see when");
  expect(viewsDialogDescription(1, 1)).toBe("1 artwork viewed · select one to see when");
  expect(viewsDialogDescription(20, 130)).toBe("Showing the 20 most recently viewed of 130 artworks · select one to see when");
});
