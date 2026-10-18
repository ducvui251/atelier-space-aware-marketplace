import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, expect, it, vi } from "vitest";
import { CARD_SIZE, DISCOVER_GRID, DISCOVER_SECTION } from "@/components/home/carousel";
import HomeLoading from "./loading";

beforeEach(() => vi.stubGlobal("React", React));

it("the loading state has the final Discover layout: text placeholders left, the big card placeholder right", () => {
  const html = renderToStaticMarkup(<HomeLoading />);
  for (const cls of [...CARD_SIZE.split(" "), ...DISCOVER_SECTION.split(" "), ...DISCOVER_GRID.split(" ")]) expect(html).toContain(cls);
  expect(html).toMatch(/<div class="[^"]*rounded-lg[^"]*h-\[70svh\][^"]*lg:h-\[clamp\(32\.5rem,calc\(100svh-8rem\),64rem\)\]/); // the card placeholder
});
