import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Artwork } from "@atelier/contracts";

const getTopViewed = vi.hoisted(() => vi.fn());
const findArtwork = vi.hoisted(() => vi.fn());
vi.mock("./clients/recommendation.client", () => ({ getTopViewed }));
vi.mock("./clients/artwork.client", () => ({ findArtwork }));

import { readTopViewed, resolveTopViewed } from "./top-viewed";

const art = (id: string, extra: Partial<Artwork> = {}) =>
  ({ id, title: `T-${id}`, artist: `A-${id}`, imageUrl: `/${id}.jpg`, price: 100, currency: "USD", availability: "available", verificationStatus: "verified", ...extra }) as Artwork;
const rank = (...ids: string[]) => ids.map((artworkId, i) => ({ artworkId, views: 10 - i }));

describe("resolveTopViewed", () => {
  const fallback = [art("x"), art("y"), art("z"), art("w")];
  const fellBack = (items: { id: string; views: number | null }[]) => expect(items.map((i) => [i.id, i.views])).toEqual([["x", null], ["y", null], ["z", null]]);

  it("resolves ranked ids from the catalog list, keeping ranking order and view counts, without any per-id lookup", () => {
    findArtwork.mockReset();
    const catalog = [art("d"), art("c"), art("b"), art("a")];
    const items = resolveTopViewed(rank("a", "b", "c", "d"), catalog, 3, fallback);
    expect(items).toEqual([
      { id: "a", title: "T-a", artist: "A-a", imageUrl: "/a.jpg", price: 100, currency: "USD", views: 10 },
      expect.objectContaining({ id: "b", views: 9 }),
      expect.objectContaining({ id: "c", views: 8 }),
    ]);
    expect(findArtwork).not.toHaveBeenCalled();
  });

  it("drops pending, sold and missing works, and caps at max", () => {
    const catalog = [art("a"), art("c", { verificationStatus: "pending" }), art("d", { availability: "sold" }), art("e"), art("f"), art("g")];
    const ranked = rank("a", "b", "c", "d", "e", "f", "g");
    expect(resolveTopViewed(ranked, catalog, 8, fallback).map((i) => [i.id, i.views])).toEqual([["a", 10], ["e", 6], ["f", 5], ["g", 4]]);
    expect(resolveTopViewed(ranked, catalog, 3, fallback).map((i) => i.id)).toEqual(["a", "e", "f"]);
  });

  it("falls back to the first max available works (views null) when the ranking is null", () => {
    fellBack(resolveTopViewed(null, [], 3, fallback));
  });

  it("falls back when fewer than 3 ranked works are usable", () => {
    fellBack(resolveTopViewed(rank("a", "b", "c"), [art("a"), art("b")], 3, fallback));
  });

  it("falls back when the ranking is empty", () => {
    fellBack(resolveTopViewed([], [art("a"), art("b"), art("c")], 3, fallback));
  });
});

describe("readTopViewed", () => {
  beforeEach(() => getTopViewed.mockReset());

  it("returns the ranked items from one ranking call", async () => {
    getTopViewed.mockResolvedValue({ items: rank("a", "b") });
    expect(await readTopViewed()).toEqual(rank("a", "b"));
    expect(getTopViewed).toHaveBeenCalledWith(30, 12, 2500);
  });

  it("returns null when the ranking call rejects or the payload is malformed (never rejects)", async () => {
    getTopViewed.mockRejectedValue(new Error("down"));
    expect(await readTopViewed()).toBeNull();
    getTopViewed.mockResolvedValue({});
    expect(await readTopViewed()).toBeNull();
    getTopViewed.mockResolvedValue(null);
    expect(await readTopViewed()).toBeNull();
  });
});
