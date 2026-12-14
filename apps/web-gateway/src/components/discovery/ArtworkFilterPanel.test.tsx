import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ArtworkFilterQuery } from "@/lib/artwork-filters";
import { ActiveFilterChips, ArtworkFilterPanel } from "./ArtworkFilterPanel";

beforeEach(() => vi.stubGlobal("React", React));

const styles = Array.from({ length: 10 }, (_, i) => ({ value: `Style ${i + 1}`, label: `Style ${i + 1}`, count: 100 - i }));
const colors = [{ value: "Blue", label: "Blue", count: 5 }, { value: "Sand", label: "Sand", count: 3 }];
const noop = () => {};
const panel = (query: ArtworkFilterQuery = {}, props: Partial<React.ComponentProps<typeof ArtworkFilterPanel>> = {}) =>
  renderToStaticMarkup(<ArtworkFilterPanel query={query} styleOptions={styles} colorOptions={colors} onChange={noop} {...props} />);

describe("ArtworkFilterPanel", () => {
  it("lists every filter group as an open section with tick boxes instead of drop-downs", () => {
    const html = panel();
    for (const title of ["Style", "Colour", "Orientation", "Size", "Price", "Edition", "Availability", "Exhibition"]) expect(html).toContain(`>${title}`);
    expect(html).not.toContain("<select");
    expect(html).toContain('type="checkbox"');
    expect((html.match(/<details/g) ?? []).length).toBe(8);
    expect(html).toContain("<details open");
  });

  it("shows the most common styles first with their counts and keeps the rest behind Show more", () => {
    const html = panel();
    expect(html).toContain("Style 1");
    expect(html).toContain("Style 6");
    expect(html).not.toContain("Style 7<");
    expect(html).toContain("Show more (4)");
  });

  it("reopens the list when a hidden style is already chosen, so the choice is never out of sight", () => {
    const html = panel({ style: "Style 9" });
    expect(html).toContain("Style 9");
    expect(html).toMatch(/checked=""[^>]*value="Style 9"|value="Style 9"[^>]*checked=""/);
  });

  it("ticks what the query chooses, in every group", () => {
    const html = panel({ style: "Style 2", color: "Blue", orientation: "portrait", size: "small", price: "under-250", edition: "original", availability: "sold" });
    for (const value of ["Style 2", "Blue", "portrait", "small", "under-250", "original", "sold"]) {
      expect(html).toMatch(new RegExp(`value="${value}"[^>]*checked=""|checked=""[^>]*value="${value}"`));
    }
  });

  it("offers works in an exhibition (the ones with Explore more) as one box, ticked from the query", () => {
    expect(panel()).toContain("In an exhibition");
    expect(panel({ exhibition: "yes" })).toMatch(/value="yes"[^>]*checked=""|checked=""[^>]*value="yes"/);
    expect(panel()).not.toMatch(/value="yes"[^>]*checked=""|checked=""[^>]*value="yes"/);
  });

  it("names each colour swatch and gives it a hit area of at least 44px", () => {
    const html = panel();
    expect(html).toContain('aria-label="Blue"');
    expect(html).toContain("min-h-11");
    expect(html).toContain("#2f6fd0");
  });

  it("says why a price range with Min above Max cannot be applied", () => {
    expect(panel({ priceMin: "500", priceMax: "100" })).toContain("Min must not be higher than Max.");
    expect(panel({ priceMin: "100", priceMax: "500" })).not.toContain("Min must not");
  });

  it("shows orientation as shapes with their names", () => {
    const html = panel();
    for (const name of ["Landscape", "Portrait", "Square"]) expect(html).toContain(name);
  });

  it("has price ranges to tick and a custom range with min and max", () => {
    const html = panel({ priceMin: "300", priceMax: "800" });
    expect(html).toContain("Under $250");
    expect(html).toContain("Over $2,000");
    expect(html).toContain("Or input a range");
    expect(html).toContain('value="300"');
    expect(html).toContain('value="800"');
  });

  it("badges a group that has a choice, so a collapsed group still says it is in use", () => {
    const html = panel({ orientation: "portrait,square" });
    expect(html).toMatch(/Orientation[\s\S]{0,200}>2</);
  });

  it("disables the boxes while results are loading", () => {
    expect((panel({}, { disabled: true }).match(/<input[^>]*type="checkbox"[^>]*\sdisabled=""/g) ?? []).length).toBeGreaterThan(10);
  });

  it("does not offer a colour group when the catalog has no colours", () => {
    expect(panel({}, { colorOptions: [] })).not.toContain(">Colour");
  });
});

describe("ActiveFilterChips", () => {
  it("shows a removable chip for each choice and a Clear all", () => {
    const html = renderToStaticMarkup(<ActiveFilterChips query={{ style: "Tempera,Fresco", size: "small" }} onChange={noop} onClear={noop} />);
    expect(html).toContain("Tempera");
    expect(html).toContain("Fresco");
    expect(html).toContain("Small &lt; 50cm");
    expect(html).toContain('aria-label="Remove Tempera"');
    expect(html).toContain("Clear all");
  });

  it("renders nothing when no filter is chosen", () => {
    expect(renderToStaticMarkup(<ActiveFilterChips query={{ page: "2" }} onChange={noop} onClear={noop} />)).toBe("");
  });
});
