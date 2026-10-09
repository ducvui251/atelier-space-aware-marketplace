import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import HomeLoading from "./(home)/loading";
import ArtworksLoading from "./artworks/(index)/loading";
import ArtistsLoading from "./artists/(index)/loading";
import ArtistProfileLoading from "./artists/[id]/loading";
import ArtworkDetailLoading from "./artworks/[id]/loading";
import CollectionDetailLoading from "./collections/[slug]/loading";
import ExhibitionsLoading from "./exhibitions/(index)/loading";
import ExhibitionLandingLoading from "./exhibitions/[slug]/loading";
import ExhibitionDemoLoading from "./exhibitions/demo/loading";
import ManageExhibitionsLoading from "./exhibitions/manage/(index)/loading";
import ExhibitionWorkspaceLoading from "./exhibitions/manage/[id]/loading";
import RoomsLoading from "./rooms/loading";

const count = (html: string, needle: string) => html.split(needle).length - 1;

// [name, component, structure the skeleton must mirror from its page]
const cases: [string, () => React.JSX.Element, (html: string) => void][] = [
  ["home", HomeLoading, (html) => {
    expect(html).toContain("lg:grid-cols-[1.05fr_0.95fr]"); // hero
    expect(count(html, "h-9 rounded-full")).toBe(5); // "Browse what you love" chips
    expect(count(html, "aspect-[9/11]")).toBe(3); // featured grid
    expect(count(html, "aspect-[4/5]")).toBe(7); // hero image + 6 mood tiles
  }],
  ["artworks list", ArtworksLoading, (html) => {
    expect(count(html, "aspect-[9/11]")).toBe(6); // 6-card grid
    expect(html).toContain("max-w-xl"); // search / filter bars
  }],
  ["artists", ArtistsLoading, (html) => {
    expect(html).toContain("lg:grid-cols-3");
    expect(count(html, "aspect-[4/5]")).toBe(6);
  }],
  ["artist profile", ArtistProfileLoading, (html) => {
    expect(html).toContain("lg:grid-cols-[0.9fr_1.1fr]");
    expect(count(html, "aspect-[9/11]")).toBe(3);
  }],
  ["artwork detail", ArtworkDetailLoading, (html) => {
    expect(html).toContain("lg:grid-cols-[1.05fr_0.95fr]"); // two columns
    expect(count(html, "gap-y-3 border-y")).toBe(1); // meta grid
    expect(count(html, "h-3 w-16")).toBe(4); // four meta labels
  }],
  ["collection detail", CollectionDetailLoading, (html) => {
    expect(html).toContain("h-[38vh]"); // banner
    expect(html).toContain("xl:grid-cols-4"); // 4-up grid
    expect(count(html, "aspect-[9/11]")).toBe(4);
  }],
  ["exhibitions", ExhibitionsLoading, (html) => {
    expect(html).toContain("sm:grid-cols-2 lg:grid-cols-3");
    expect(count(html, "aspect-[4/3]")).toBe(3);
  }],
  ["exhibition landing", ExhibitionLandingLoading, (html) => {
    expect(html).toContain("md:grid-cols-2");
    expect(count(html, "aspect-[4/3]")).toBe(1);
  }],
  ["exhibition demo", ExhibitionDemoLoading, (html) => {
    expect(html).toContain("md:grid-cols-2");
  }],
  ["exhibition manage dashboard", ManageExhibitionsLoading, (html) => {
    expect(html).toContain("md:grid-cols-2");
    expect(count(html, "bg-surface p-5")).toBe(2); // exhibition cards
  }],
  ["exhibition workspace", ExhibitionWorkspaceLoading, (html) => {
    expect(html).toContain("max-w-none"); // full-width container
    expect(html).toContain("h-[70vh]"); // large editor block
  }],
  ["rooms", RoomsLoading, (html) => {
    expect(html).toContain("lg:grid-cols-[1fr_320px]"); // canvas + control rail
    expect(html).toContain("md:aspect-[16/10]");
  }],
];

describe("route loading skeletons", () => {
  beforeEach(() => { vi.stubGlobal("React", React); }); // vitest compiles JSX with the classic runtime
  it.each(cases)("%s is an accessible busy region that mirrors its page", (_name, Loading, structure) => {
    const html = renderToStaticMarkup(Loading());
    expect(html).toContain('role="status"');
    expect(html).toContain('aria-busy="true"');
    expect(html).toContain("Loading");
    structure(html);
  });
});
