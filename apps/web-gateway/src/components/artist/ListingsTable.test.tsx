import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ExhibitionChips } from "./ExhibitionChips";
import { ListingsTable, listingsPerPage, rowStatus } from "./ListingsTable";
import type { Artwork } from "@/types";

beforeEach(() => vi.stubGlobal("React", React));

const work = (over: Partial<Artwork> = {}) => ({
  id: "w1", title: "Beautiful summer", artistId: "a1", artist: "Jonathan Mark", price: 1000, currency: "USD", imageUrl: "/x.jpg",
  verificationStatus: "verified", availability: "available", creationMethod: "human", aiDetectionStatus: "none", orientation: "portrait", ...over,
}) as Artwork;
const table = (items: Artwork[], ex?: Record<string, { slug: string; title: string }[]>) => renderToStaticMarkup(<ListingsTable items={items} exhibitionsByArtwork={ex} onChanged={() => undefined} />);

describe("ExhibitionChips", () => {
  const html = (exhibitions: { slug: string; title: string }[] | undefined) => renderToStaticMarkup(<ExhibitionChips exhibitions={exhibitions} />);

  it("says Not placed for a work that hangs nowhere, and a dash (unknown) when the lookup failed", () => {
    expect(html([])).toContain("Not placed");
    const unknown = html(undefined);
    expect(unknown).toContain("—");
    expect(unknown).not.toContain("Not placed");
  });

  it("shows the first exhibition as a link and counts the rest, naming them in the tooltip", () => {
    const out = html([{ slug: "morning", title: "The Morning Room" }, { slug: "round", title: "Round Gallery" }, { slug: "under", title: "Underground Gallery" }]);
    expect(out).toContain('href="/exhibitions/morning"');
    expect(out).toContain("The Morning Room");
    expect(out).toContain("+2");
    expect(out).toContain('title="Round Gallery, Underground Gallery"');
    expect(out).not.toContain("/exhibitions/round");
  });

  it("keeps one chip inside the cell, truncated", () => {
    expect(html([{ slug: "s", title: "A very long exhibition title that must not grow the row" }])).toMatch(/class="[^"]*truncate/);
  });
});

describe("rowStatus", () => {
  it("separates Rejected from Pending, and shows sale state once a work is live", () => {
    expect(rowStatus(work({ verificationStatus: "rejected" }))).toEqual({ label: "Rejected", variant: "destructive" });
    expect(rowStatus(work({ verificationStatus: "pending" }))).toEqual({ label: "Pending review", variant: "warning" });
    expect(rowStatus(work())).toEqual({ label: "Verified", variant: "success" });
    expect(rowStatus(work({ availability: "sold" })).label).toBe("Sold");
    expect(rowStatus(work({ availability: "reserved" })).label).toBe("Reserved");
  });
});

describe("ListingsTable", () => {
  it("has the columns in order, each header scoped, with the action and image headers read out only to screen readers", () => {
    const out = table([work()]);
    expect([...out.matchAll(/<th scope="col"[^>]*>(.*?)<\/th>/g)].map((m) => m[1].replace(/<[^>]+>/g, ""))).toEqual(["Image", "Title", "Status", "Price", "In exhibitions", "Action"]);
    expect(out).toContain('<caption class="sr-only">Your listings</caption>');
  });

  it("renders a row per work with price, status and the exhibitions of that work", () => {
    const out = table([work(), work({ id: "w2", title: "Old Pat" })], { w1: [{ slug: "morning", title: "The Morning Room" }], w2: [] });
    expect(out).toContain("Beautiful summer");
    expect(out).toContain("$1,000");
    expect(out).toContain("The Morning Room");
    expect(out).toContain("Not placed");
    expect(out).toContain("/artist/artworks/w1/edit");
  });

  it("gives an AI-labelled work no price", () => {
    const out = table([work({ creationMethod: "ai_generated", aiDetectionStatus: "none" })]);
    expect(out).toContain("For viewing only");
    expect(out).not.toContain("$1,000");
  });

  it("offers rejection details without adding another row, and offers Fix", () => {
    const out = table([work({ verificationStatus: "rejected", verificationNote: "The image is blurry" })]);
    expect(out).toContain("Rejection reason");
    expect(out).toContain('aria-label="Rejection reason for Beautiful summer"');
    expect(out.match(/<tr\b/g)).toHaveLength(2);
    expect(out).toContain(">Fix<");
  });

  it("keeps the action a 44px target", () => {
    expect(table([work()])).toMatch(/<a[^>]*min-h-11[^>]*>Edit<\/a>/);
  });
});

describe("ExhibitionChips for assistive tech and odd slugs", () => {
  it("spells the extra exhibitions out for screen readers and encodes the slug in the link", () => {
    const out = renderToStaticMarkup(<ExhibitionChips exhibitions={[{ slug: "a b", title: "First" }, { slug: "c", title: "Second" }]} />);
    expect(out).toContain('href="/exhibitions/a%20b"');
    expect(out).toContain('<span class="sr-only"> more: Second</span>');
  });
});

describe("BackToListings", () => {
  it("is a link to the listings with an accessible 44px target", async () => {
    const { BackToListings } = await import("./BackToListings");
    const out = renderToStaticMarkup(<BackToListings />);
    expect(out).toContain('href="/artist"');
    expect(out).toContain("min-h-11");
    expect(out).toContain("Back to listings");
  });
});

describe("row entrance motion", () => {
  it("rises each row in with a stagger that stops growing after six rows, so a long page never waits long", () => {
    const out = table(Array.from({ length: 9 }, (_, i) => work({ id: `w${i}`, title: `Work ${i}` })));
    const steps = [...out.matchAll(/class="rise-in[^"]*" style="[^"]*--i:([\d.]+)"/g)].map((m) => Number(m[1]));
    expect(steps).toEqual([0, 0.5, 1, 1.5, 2, 2.5, 2.5, 2.5, 2.5]); // x 50 ms: 125 ms at most
  });
});

describe("listingsPerPage", () => {
  it("fits whole rows after the heading and border", () => {
    expect([150, 210, 378, 798, 10000].map(listingsPerPage)).toEqual([1, 2, 4, 9, 60]);
  });
});
