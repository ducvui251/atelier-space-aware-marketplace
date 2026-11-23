import { describe, expect, it } from "vitest";
import type { Artist } from "@/types";
import { initialsOf, pageOfArtists } from "./artist-list";

const artist = (n: number, imageUrl = "/p.jpg") => ({ id: `a${n}`, displayName: `Artist ${n}`, imageUrl }) as Artist;

describe("pageOfArtists", () => {
  const all = Array.from({ length: 30 }, (_, i) => artist(i + 1));

  it("12 per page and the total page count", () => {
    const first = pageOfArtists(all, 1);
    expect(first.items.map((a) => a.id)).toEqual(all.slice(0, 12).map((a) => a.id));
    expect(first.totalPages).toBe(3);
    expect(pageOfArtists(all, 3).items).toHaveLength(6);
  });

  it("a page past the end or below 1 shows the nearest real page", () => {
    expect(pageOfArtists(all, 99).page).toBe(3);
    expect(pageOfArtists(all, 0).page).toBe(1);
  });

  it("an empty list is one empty page", () => {
    expect(pageOfArtists([], 1)).toEqual({ items: [], page: 1, totalPages: 1 });
  });

  it("artists with a portrait come first and keep their order", () => {
    const mixed = [artist(1, ""), artist(2), artist(3, ""), artist(4)];
    expect(pageOfArtists(mixed, 1).items.map((a) => a.id)).toEqual(["a2", "a4", "a1", "a3"]);
  });
});

describe("initialsOf", () => {
  it("first and last word, in capitals", () => {
    expect(initialsOf("Carlo Dolci")).toBe("CD");
    expect(initialsOf("Pieter van Lichten")).toBe("PL");
    expect(initialsOf('Arent Arentz "Cabel"')).toBe("AC");
  });

  it("one word, accents and nothing at all", () => {
    expect(initialsOf("Monet")).toBe("M");
    expect(initialsOf("Émile Zola")).toBe("ÉZ");
    expect(initialsOf("  ")).toBe("?");
  });
});
