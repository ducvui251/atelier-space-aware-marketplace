import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, expect, it, vi } from "vitest";
import { STAGE_ROOMS } from "@/lib/stage/stage-rooms";

const nav = vi.hoisted(() => ({ pathname: "/" }));
vi.mock("next/navigation", () => ({ usePathname: () => nav.pathname, useRouter: () => ({}) }));

import { SiteChrome } from "@/components/layout/SiteChrome";

beforeEach(() => vi.stubGlobal("React", React));

const render = (pathname: string) => {
  nav.pathname = pathname;
  return renderToStaticMarkup(
    <SiteChrome header={<header>head</header>} footer={<footer>foot</footer>}>
      <p>sheet content</p>
    </SiteChrome>,
  );
};

it("Home: photo hero with the h1 and Walk in, then the page on the sheet", () => {
  const html = render("/");
  expect(html).toContain('data-stage="hero"');
  expect(html).toMatch(/<h1[^>]*>Art that belongs in your space\.<\/h1>/);
  expect(html).toMatch(/<a[^>]*href="\/artworks"[^>]*>Walk in/);
  expect(html).toContain('<main id="stage-content" class="stage-sheet"><p>sheet content</p></main>'); // "View full page" lands here
  expect(html).toContain('<div class="stage-copy" data-copy="visible">'); // first paint: copy up, not inert
  expect(html).toContain('<div class="stage-fx stage-dim"></div>'); // clear until JS reads the scroll (CSS opacity 0)
  expect(html).toContain('<div class="relative z-10 flow-root bg-background stage-footer"><footer>');
  const walls = html.match(/class="stage-walls"[^>]*><picture>.*?<\/picture>/)?.[0] ?? "";
  expect(walls).toContain("/stage/home-1280.avif 1280w");
  expect(walls).toContain("/stage/home-1920.avif 1920w");
  expect(walls).toMatch(/fetchpriority="high"/i); // React SSR keeps the camelCase name; HTML attributes are case-insensitive
  // bFull holds the same file under the walls: only the walls layer asks for high priority
  expect(html.match(/class="stage-full"[^>]*><picture>.*?<\/picture>/)?.[0]).toMatch(/fetchpriority="auto"/i);
});

it("Stage layers are hidden from assistive tech", () => {
  const stage = render("/").match(/<div[^>]*class="stage"[^>]*>/)?.[0];
  expect(stage).toContain('aria-hidden="true"');
});

it("other rooms put the hero title in a <p>, never an <h1>", () => {
  const html = render("/artworks");
  expect(html).toMatch(/<p[^>]*>Every wall, a different hand\.<\/p>/);
  expect(html).not.toContain("<h1");
});

it("the door room's CTA is a button, not a link", () => {
  expect(render("/exhibitions")).toMatch(/<button type="button" class="stage-cta">Enter exhibition<\/button>/);
});

it("the white-out veil renders on stage and non-stage routes alike (it must outlive the route change into the viewer)", () => {
  for (const route of ["/", "/exhibitions", "/exhibitions/some-show", "/artworks/abc"]) {
    expect(render(route)).toContain('<div class="stage-veil" aria-hidden="true"></div>');
  }
});

const hrefOf = (html: string, cls: string) =>
  html.match(new RegExp(`<a[^>]*class="${cls}"[^>]*>`))?.[0].match(/href="([^"]*)"/)?.[1] ?? null;

// route, CTA href (null = the door button), Back href (null = first room)
it.each([
  ["/", "/artworks", null],
  ["/artworks", "/artists", "/"],
  ["/artists", "/exhibitions", "/artworks"],
  ["/exhibitions", null, "/artists"],
  ["/rooms", "/collections", "/exhibitions"],
  ["/collections", "/artworks", "/rooms"],
])("%s: CTA %s, Back %s", (route, cta, back) => {
  const html = render(route);
  expect(hrefOf(html, "stage-cta")).toBe(cta);
  expect(hrefOf(html, "stage-back")).toBe(back);
  if (back) {
    expect(html).toMatch(/<a[^>]*class="stage-back"[^>]*>Back<\/a>/);
    const label = STAGE_ROOMS.find((r) => r.route === back)!.label; // names the destination for screen readers
    expect(html).toMatch(new RegExp(`<a[^>]*class="stage-back"[^>]*aria-label="Back to ${label}"[^>]*>`));
  }
  if (!cta) expect(html).toMatch(/<button[^>]*class="stage-cta"[^>]*>/);
  // Back and the CTA live in the copy, so they hide and go inert with it during travel
  const copy = html.match(/<div class="stage-copy".*/)?.[0] ?? "";
  expect(copy).toContain(back ? 'class="stage-back"' : 'class="stage-cta"');
});

// "View full page": a real anchor (works without JS), after the CTA and before Back
it.each(STAGE_ROOMS.map((r, i) => [r.route, i] as const))("%s: View full page jumps to the sheet", (route, i) => {
  const html = render(route);
  const actions = html.match(/<div class="stage-actions">(.*?)<\/div>/)?.[1] ?? "";
  const order = [...actions.matchAll(/class="(stage-[\w-]+)"/g)].map((m) => m[1]);
  expect(order).toEqual(i === 0 ? ["stage-cta", "stage-ghost"] : ["stage-cta", "stage-ghost", "stage-back"]);
  expect(hrefOf(html, "stage-ghost")).toBe("#stage-content");
  expect(actions).toMatch(/<a[^>]*class="stage-ghost"[^>]*>View full page<svg[^>]*aria-hidden="true"/);
  expect(html).toContain('<main id="stage-content" class="stage-sheet">');
});

it("non-stage routes: data-stage off, no hero copy, no photo, plain main", () => {
  const html = render("/exhibitions/demo"); // the demo walk: neither a stage room nor a glass page
  expect(html).not.toMatch(/stage-content|View full page/);
  expect(html).toContain('data-stage="off"');
  for (const room of STAGE_ROOMS) expect(html).not.toContain(room.title);
  expect(html).not.toContain("<picture");
  expect(html).toContain('<main class="flex-1"><p>sheet content</p></main>');
  expect(html).not.toMatch(/stage-footer|stage-dim/); // paper footer, no dim
});

it("an exhibition's landing page wears the glass without a hero or a walk", () => {
  const html = render("/exhibitions/vr");
  expect(html).toContain('data-stage="sheet"'); // glass header and tokens
  expect(html).toContain('<main class="stage-sheet"><p>sheet content</p></main>'); // no hero, nothing to scroll past
  expect(html).toContain("stage-footer");
  expect(html).not.toContain("stage-hero");
  expect(html).not.toContain("<picture"); // the stage photo layers belong to the rooms; the page draws its own backdrop
});

// route, photo stem
it.each([
  ["/artworks/abc", "artworks"],
  ["/artists/9", "artists"],
  ["/cart", "home"],
  ["/login", "exhibitions"],
  ["/forgot-password", "exhibitions"],
])("%s: the page group's photo behind the glass sheet, no hero and no walk", (route, photo) => {
  const html = render(route);
  expect(html).toContain('data-stage="sheet"');
  expect(html).toContain('<main class="stage-sheet"><p>sheet content</p></main>');
  expect(html).toContain("stage-footer");
  expect(html).not.toContain("stage-hero");
  expect(html.match(/class="glass-backdrop"/g)).toHaveLength(1);
  expect(html).toContain(`/stage/${photo}-1280.avif`);
  expect(html).toMatch(/<div class="glass-backdrop" aria-hidden="true"><picture>.*<img[^>]*alt=""/);
});

it("the artist and admin areas ship their own shells: no storefront header or footer, no stage, no backdrop", () => {
  for (const p of ["/artist", "/artist/orders", "/artist/artworks/new", "/artist/account", "/exhibitions/manage", "/exhibitions/manage/abc", "/exhibitions/invitations", "/admin"]) {
    const html = render(p);
    expect(html).not.toContain("glass-backdrop");
    expect(html).not.toContain("data-stage"); // each shell sets its own (ArtistShell: work)
    expect(html).not.toContain("<header>");
    expect(html).not.toContain("<footer>");
    expect(html).toContain("sheet content");
  }
});

it("a path that only starts like the artist area (/artists) is still a storefront page", () => {
  expect(render("/artists")).toContain("<header>head</header>");
});

it("the exhibition landing draws its own backdrop, not SiteChrome's", () => {
  expect(render("/exhibitions/vr")).not.toContain("glass-backdrop");
});

it("the exhibition demo stays paper, with the storefront chrome", () => {
  const html = render("/exhibitions/demo");
  expect(html).toContain('data-stage="off"');
  expect(html).toContain('<main class="flex-1">');
});

