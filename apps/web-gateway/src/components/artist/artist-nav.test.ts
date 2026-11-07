import { expect, it } from "vitest";
import { ARTIST_NAV, activeArtistHref } from "./artist-nav";

it("lists the five workspace areas in order", () => {
  expect(ARTIST_NAV.map((item) => item.label)).toEqual(["Listings", "Orders", "Analytics", "Exhibitions", "Account"]);
});

it("marks the section the page belongs to, and Listings for the listing forms", () => {
  const cases: [string, string][] = [
    ["/artist", "/artist"],
    ["/artist/artworks/new", "/artist"],
    ["/artist/artworks/abc/edit", "/artist"],
    ["/artist/orders", "/artist/orders"],
    ["/artist/analytics", "/artist/analytics"],
    ["/artist/account", "/artist/account"],
    ["/exhibitions/manage", "/exhibitions/manage"],
    ["/exhibitions/manage/abc", "/exhibitions/manage"],
    ["/exhibitions/invitations", "/exhibitions/manage"],
  ];
  for (const [path, href] of cases) expect(activeArtistHref(path)).toBe(href);
});

it("does not mistake a longer name for a section (/artist/ordersX)", () => {
  expect(activeArtistHref("/artist/ordersX")).toBe("/artist");
});
