import { expect, it } from "vitest";
import { deriveOptions } from "./artwork-filters";

it("lists each value once, sorted, across all artworks", () => {
  const artworks = [{ style: ["Modern", "Abstract"] }, { style: ["Abstract"] }, { style: [] }];
  expect(deriveOptions(artworks, (a) => a.style)).toEqual([
    { value: "Abstract", label: "Abstract" },
    { value: "Modern", label: "Modern" },
  ]);
});
