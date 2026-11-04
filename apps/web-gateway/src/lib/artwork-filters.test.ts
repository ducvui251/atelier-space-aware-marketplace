import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  COLOR_PALETTE,
  PRICE_BUCKETS,
  SIZE_OPTIONS,
  activeFilterChips,
  catalogSearchFor,
  colorSwatch,
  deriveCountedOptions,
  deriveOptions,
  listOf,
  priceRangesParam,
  queryFromParams,
  searchString,
  toPageNumber,
  toggleListValue,
  type ArtworkFilterQuery,
} from "./artwork-filters";

it("lists each value once, sorted, across all artworks", () => {
  const artworks = [{ style: ["Modern", "Abstract"] }, { style: ["Abstract"] }, { style: [] }];
  expect(deriveOptions(artworks, (a) => a.style)).toEqual([
    { value: "Abstract", label: "Abstract" },
    { value: "Modern", label: "Modern" },
  ]);
});

describe("deriveCountedOptions", () => {
  it("counts the works behind each value and puts the most common first, ties alphabetical", () => {
    const artworks = [{ style: ["Tempera"] }, { style: ["Oil", "Tempera"] }, { style: ["Oil"] }, { style: ["Oil"] }, { style: ["Fresco"] }];
    expect(deriveCountedOptions(artworks, (a) => a.style)).toEqual([
      { value: "Oil", label: "Oil", count: 3 },
      { value: "Tempera", label: "Tempera", count: 2 },
      { value: "Fresco", label: "Fresco", count: 1 },
    ]);
  });

  it("counts a value once per work even if the work repeats it", () => {
    expect(deriveCountedOptions([{ style: ["Oil", "Oil"] }], (a) => a.style)).toEqual([{ value: "Oil", label: "Oil", count: 1 }]);
  });
});

describe("list values", () => {
  it("reads a comma list and ignores blanks", () => {
    expect(listOf("Oil Painting,Tempera")).toEqual(["Oil Painting", "Tempera"]);
    expect(listOf(" a , ,b,")).toEqual(["a", "b"]);
    expect(listOf(undefined)).toEqual([]);
  });

  it("toggling adds a value, removes it again and gives undefined when the last one goes", () => {
    expect(toggleListValue(undefined, "Tempera")).toBe("Tempera");
    expect(toggleListValue("Tempera", "Fresco")).toBe("Tempera,Fresco");
    expect(toggleListValue("Tempera,Fresco", "Tempera")).toBe("Fresco");
    expect(toggleListValue("Fresco", "Fresco")).toBeUndefined();
  });
});

describe("price", () => {
  it("offers contiguous ranges with no gaps between them", () => {
    expect(PRICE_BUCKETS.map((bucket) => bucket.range)).toEqual(["0-250", "250-500", "500-1000", "1000-2000", "2000-"]);
  });

  it("sends the chosen buckets and a custom range as alternatives", () => {
    expect(priceRangesParam({ price: "under-250,over-2000" })).toBe("0-250,2000-");
    expect(priceRangesParam({ priceMin: "300", priceMax: "800" })).toBe("300-800");
    expect(priceRangesParam({ price: "under-250", priceMin: "300" })).toBe("0-250,300-");
    expect(priceRangesParam({})).toBeUndefined();
  });

  it("ignores a custom range that is not numbers or runs backwards", () => {
    expect(priceRangesParam({ priceMin: "abc" })).toBeUndefined();
    expect(priceRangesParam({ priceMin: "900", priceMax: "100" })).toBeUndefined();
  });
});

describe("size options", () => {
  it("name the four sizes in order", () => {
    expect(SIZE_OPTIONS.map((option) => option.value)).toEqual(["small", "medium", "large", "xl"]);
  });
});

describe("colour swatches", () => {
  it("gives every palette colour a hex value and a neutral fallback for unknown ones", () => {
    expect(COLOR_PALETTE.length).toBe(16);
    for (const [name, hex] of COLOR_PALETTE) expect(colorSwatch(name)).toBe(hex);
    expect(colorSwatch("Nonexistent")).toMatch(/^#[0-9a-f]{6}$/i);
  });

  it("is the same palette the colour-from-image script uses", () => {
    const script = readFileSync(join(__dirname, "../../../../scripts/artwork-colors.mjs"), "utf8");
    const scripted = [...script.matchAll(/\["([A-Za-z ]+)", "(#[0-9a-f]{6})"\]/gi)].slice(0, COLOR_PALETTE.length).map((m) => [m[1], m[2]]);
    expect(scripted).toEqual(COLOR_PALETTE);
  });
});

describe("activeFilterChips", () => {
  const query: ArtworkFilterQuery = { style: "Tempera,Fresco", orientation: "portrait", size: "small", price: "under-250", priceMin: "300", q: "moon" };
  const chips = activeFilterChips(query);

  it("makes one chip per chosen value, labelled for people", () => {
    expect(chips.map((chip) => chip.label)).toEqual(["“moon”", "Tempera", "Fresco", "Portrait", "Small < 50cm", "Under $250", "From $300"]);
  });

  it("removing a chip drops just that value", () => {
    expect(chips.find((chip) => chip.label === "Tempera")?.remove).toEqual({ style: "Fresco" });
    expect(chips.find((chip) => chip.label === "Portrait")?.remove).toEqual({ orientation: undefined });
    expect(chips.find((chip) => chip.label === "From $300")?.remove).toEqual({ priceMin: undefined, priceMax: undefined });
  });

  it("has a chip for the exhibition filter that removes just itself", () => {
    const chip = activeFilterChips({ exhibition: "yes", size: "small" }).find((entry) => entry.label === "In an exhibition");
    expect(chip?.remove).toEqual({ exhibition: undefined });
    expect(activeFilterChips({ exhibition: "no" })).toEqual([]);
  });

  it("has no chips when nothing is chosen, and the page number is not a filter", () => {
    expect(activeFilterChips({})).toEqual([]);
    expect(activeFilterChips({ page: "3" })).toEqual([]);
  });
});

describe("queryFromParams", () => {
  const from = (search: string) => queryFromParams((name) => new URLSearchParams(search).get(name));

  it("reads every filter from the URL, trimmed, and drops blanks", () => {
    expect(from("?q=%20moon%20&style=Tempera,Fresco&color=Blue&orientation=portrait&size=small&price=under-250&priceMin=300&priceMax=800&edition=original&availability=sold&exhibition=yes&page=3")).toEqual({
      q: "moon", style: "Tempera,Fresco", color: "Blue", orientation: "portrait", size: "small", price: "under-250", priceMin: "300", priceMax: "800", edition: "original", availability: "sold", exhibition: "yes", page: "3",
    });
    expect(from("?style=&q=%20%20")).toEqual({});
    expect(from("")).toEqual({});
  });
});

describe("toPageNumber", () => {
  it("is a positive whole number, else page 1", () => {
    expect(toPageNumber("3")).toBe(3);
    for (const bad of [undefined, "", "0", "-2", "1.5", "abc"]) expect(toPageNumber(bad)).toBe(1);
  });
});

describe("catalogSearchFor", () => {
  it("turns a query into the catalog's search: price alternatives, the exhibition flag, one page of results, Explore works first", () => {
    expect(catalogSearchFor({ q: "moon", style: "Oil", size: "small", price: "under-250", exhibition: "yes" }, 2)).toEqual({
      q: "moon", style: "Oil", color: undefined, orientation: undefined, edition: undefined, availability: undefined, size: "small",
      priceRanges: "0-250", inExhibition: "true", kind: "human", page: 2, limit: 18, exploreFirst: "true",
    });
  });

  it("sends no exhibition flag unless it is exactly yes", () => {
    expect(catalogSearchFor({ exhibition: "no" }, 1).inExhibition).toBeUndefined();
    expect(catalogSearchFor({}, 1).inExhibition).toBeUndefined();
  });
});

describe("searchString", () => {
  it("is empty for no filters and a stable, encoded query string otherwise", () => {
    expect(searchString({})).toBe("");
    expect(searchString({ page: "1" })).toBe("");
    expect(searchString({ style: "Oil Painting,Fresco", page: "2", q: "a&b" })).toBe("?q=a%26b&style=Oil+Painting%2CFresco&page=2");
  });

  it("reads back into the same query", () => {
    const query = { q: "moon", style: "Tempera,Fresco", price: "under-250", priceMin: "300", exhibition: "yes", page: "4" };
    expect(queryFromParams((name) => new URLSearchParams(searchString(query)).get(name))).toEqual(query);
  });
});

describe("the Original works / Made with AI tab", () => {
  it("searches Original works unless the tab is exactly ai", () => {
    expect(catalogSearchFor({}, 1).kind).toBe("human");
    expect(catalogSearchFor({ kind: "robot" }, 1).kind).toBe("human");
    expect(catalogSearchFor({ kind: "ai" }, 1).kind).toBe("ai");
  });

  it("keeps the tab in the URL, and leaves it out for the default tab", () => {
    expect(queryFromParams((name) => (name === "kind" ? "ai" : undefined))).toEqual({ kind: "ai" });
    expect(searchString({ kind: "ai", style: "Oil" })).toBe("?style=Oil&kind=ai");
    expect(searchString({})).toBe("");
  });
});
