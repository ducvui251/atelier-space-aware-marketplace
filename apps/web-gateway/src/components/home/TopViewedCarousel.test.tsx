import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, expect, it, vi } from "vitest";
import type { TopViewedItem } from "@/lib/gateway/top-viewed";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { TITLE_LINES, TITLE_PAD_REM, ZONE_INSET_REM } from "./carousel";
import { TopViewedCarousel } from "./TopViewedCarousel";

beforeEach(() => vi.stubGlobal("React", React));

const item = (n: number, over: Partial<TopViewedItem> = {}): TopViewedItem => ({
  id: `art-${n}`,
  title: `Title ${n}`,
  artist: `Artist ${n}`,
  imageUrl: "/img/x.jpg",
  price: 1200,
  currency: "USD",
  views: 1240,
  ...over,
});
const render = (items: TopViewedItem[]) => renderToStaticMarkup(<TopViewedCarousel items={items} />);
const link = (html: string, n: number) => html.match(new RegExp(`<a[^>]*href="/artworks/art-${n}"[^>]*>`))?.[0] ?? "";

it("renders nothing for an empty list (Home must never break)", () => {
  expect(render([])).toBe("");
});

it("one artwork: the link and the title, with no controls", () => {
  const html = render([item(1)]);
  expect(link(html, 1)).toContain('href="/artworks/art-1"');
  expect(html).toContain(">Title 1<");
  expect(html).not.toMatch(/Previous artwork|Next artwork|<button/);
  expect(html).not.toContain("aria-roledescription");
});

it("the card shows only the painting and its title: artist, price and views are in the link's label, not on the card", () => {
  const html = render([item(1), item(2)]);
  expect(link(html, 1)).toContain('aria-label="Title 1 by Artist 1, $1,200, Most viewed · 1,240 views"');
  const visible = html.replace(/aria-label="[^"]*"/g, "");
  for (const text of ["Artist 1", "$1,200", "Most viewed", "1,240"]) expect(visible).not.toContain(text);
  expect(visible).toContain(">Title 1<");
});

it("a work without a ranking is labelled Featured", () => {
  expect(link(render([item(1, { views: null }), item(2)]), 1)).toContain("Title 1 by Artist 1, $1,200, Featured");
});

it("the region is 'Most viewed artworks' for a ranking and 'Featured artworks' for the fallback", () => {
  expect(render([item(1), item(2)])).toContain('aria-label="Most viewed artworks"');
  const fallback = render([item(1, { views: null }), item(2, { views: null })]);
  expect(fallback).toContain('aria-label="Featured artworks"');
  expect(fallback).not.toContain("Most viewed artworks");
});

it("no slide is preloaded: Discover sits below the hero and must not compete with it for LCP", () => {
  const img = render([item(1), item(2)]).match(/<img[^>]*>/)?.[0] ?? "";
  expect(img).toContain('loading="lazy"');
  expect(img).not.toMatch(/fetchPriority/i);
});

it("three artworks: a labelled carousel, three slides, only the first slide visible", () => {
  const html = render([item(1), item(2), item(3)]);
  expect(html).toContain('aria-roledescription="carousel"');
  const slides = html.match(/<div[^>]*aria-roledescription="slide"[^>]*>/g) ?? [];
  expect(slides).toHaveLength(3);
  slides.forEach((slide, i) => {
    expect(slide).toContain(`aria-label="${i + 1} of 3"`);
    if (i === 0) expect(slide).not.toContain("aria-hidden");
    else expect(slide).toContain('aria-hidden="true"');
  });
  for (const n of [1, 2, 3]) expect(html).toContain(`href="/artworks/art-${n}"`);
});

it("the card has no progress bar or timer line (the slide just changes when its time is up)", () => {
  expect(render([item(1), item(2)])).not.toContain("carousel-progress");
});

it("navigation lives in the picture: two real buttons, no dots, no counter, no arrow bar, whatever the count", () => {
  for (const n of [2, 3, 10]) {
    const html = render(Array.from({ length: n }, (_, i) => item(i + 1)));
    expect(html.match(/<button/g)).toHaveLength(2);
    expect(html).not.toMatch(/Show artwork|\d \/ \d|border-t|aria-current/);
  }
});

it("the left and right of the picture are the step zones, named for screen readers; the middle is left to the link", () => {
  const html = render([item(1), item(2)]);
  const [prev, next] = html.match(/<button[^>]*>.*?<\/button>/g) ?? [];
  expect(prev).toContain("left-0");
  expect(prev).toContain("w-[35%]");
  expect(prev).toContain("cursor-w-resize");
  expect(prev).toContain('<span class="sr-only">Previous artwork</span>');
  expect(next).toContain("right-0");
  expect(next).toContain("cursor-e-resize");
  expect(next).toContain('<span class="sr-only">Next artwork</span>');
  for (const zone of [prev, next]) {
    expect(zone).toContain("absolute");
    expect(zone).toContain("top-0"); // full height of the picture, down to the title block
    expect(zone).not.toContain("w-full");
  }
});

it("the whole title block stays the link: the zones stop above it (ZONE_INSET_REM covers its padding and its clamped lines)", () => {
  const html = render([item(1), item(2)]);
  const zones = html.match(/<button[^>]*>/g) ?? [];
  expect(zones).toHaveLength(2);
  for (const zone of zones) expect(zone).toContain(`style="bottom:${ZONE_INSET_REM}rem"`);
  // the block the zones must clear: padding-bottom TITLE_PAD_REM and a title clamped to TITLE_LINES lines
  expect(html).toMatch(new RegExp(`<div class="absolute inset-x-0 bottom-0[^"]*" style="padding-bottom:${TITLE_PAD_REM}rem"><p class="[^"]*line-clamp-${TITLE_LINES}[ "]`));
});

it("a mouse resting on the card must not stop it: the card has no hover handlers (autoplay only yields to keyboard focus)", () => {
  const source = readFileSync(fileURLToPath(new URL("./TopViewedCarousel.tsx", import.meta.url)), "utf8");
  expect(source).not.toMatch(/onPointer(Enter|Leave|Over|Out)|onMouse(Enter|Leave|Over|Out)/);
});

it("the hint chevron fades in only under a mouse or keyboard focus, and is never shown on touch", () => {
  const html = render([item(1), item(2)]);
  const chevrons = html.match(/<span class="[^"]*opacity-0[^"]*"[^>]*aria-hidden="true">/g) ?? [];
  expect(chevrons).toHaveLength(2);
  for (const c of chevrons) {
    expect(c).toContain("group-hover/zone:opacity-100");
    expect(c).toContain("group-focus-visible/zone:opacity-100");
    expect(c).not.toContain("hover:none");
  }
});

it("full bleed: the picture fills the whole card (cover, nothing around it), cropped from the bottom so faces stay", () => {
  const html = render([item(1), item(2)]);
  const img = html.match(/<img[^>]*>/)?.[0] ?? "";
  expect(img).toMatch(/class="object-cover object-\[center_25%\]"/);
  expect(img).toContain("position:absolute;height:100%;width:100%;left:0;top:0"); // next/image fill
  expect(html).not.toMatch(/object-contain|\bp-4\b/); // no matte, no padding
  expect(html).not.toContain("border-t"); // no separate bar under the picture
  expect(html).toMatch(/role="region"[^>]*class="[^"]*\boverflow-hidden rounded-lg\b/); // the corners belong to the card
  expect(html).not.toMatch(/role="region"[^>]*class="[^"]*\bbg-surface\b/); // no glass blur under an opaque picture
});

it("a tall card: 70svh on phones, nearly the viewport on desktop, the picture sized for ~37vw", () => {
  const html = render([item(1), item(2)]);
  expect(html).toMatch(/role="region"[^>]*class="[^"]*\bh-\[70svh\][ "]/);
  expect(html).toContain("lg:h-[clamp(32.5rem,calc(100svh-8rem),64rem)]");
  expect(html).toContain('sizes="(min-width: 1024px) 37vw, 100vw"');
});

it("the title sits over the foot of the picture on a dark scrim, in the display font", () => {
  const html = render([item(1), item(2)]);
  expect(html).toMatch(/<div class="absolute inset-x-0 bottom-0 bg-gradient-to-t from-ink\/80 via-ink\/40 to-transparent[^"]*"[^>]*><p class="[^"]*font-display[^"]*text-on-image[^"]*">Title 1<\/p>/);
});
