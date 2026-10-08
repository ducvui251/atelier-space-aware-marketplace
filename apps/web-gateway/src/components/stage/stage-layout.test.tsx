import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, expect, it, vi } from "vitest";
import { STAGE_ROOMS } from "@/lib/stage/stage-rooms";

const nav = vi.hoisted(() => ({ pathname: "/" }));
vi.mock("next/navigation", () => ({ usePathname: () => nav.pathname }));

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
  expect(html).toContain('<main class="stage-sheet"><p>sheet content</p></main>');
  const picture = html.match(/<picture>.*?<\/picture>/)?.[0] ?? "";
  expect(picture).toContain("/stage/home-1280.avif 1280w");
  expect(picture).toContain("/stage/home-1920.avif 1920w");
  expect(picture).toMatch(/fetchpriority="high"/i); // React SSR keeps the camelCase name; HTML attributes are case-insensitive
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
  expect(render("/exhibitions")).toMatch(/<button[^>]*>Enter exhibition<\/button>/);
});

it("non-stage routes: data-stage off, no hero copy, no photo, plain main", () => {
  const html = render("/artworks/abc");
  expect(html).toContain('data-stage="off"');
  for (const room of STAGE_ROOMS) expect(html).not.toContain(room.title);
  expect(html).not.toContain("<picture");
  expect(html).toContain('<main class="flex-1"><p>sheet content</p></main>');
});
