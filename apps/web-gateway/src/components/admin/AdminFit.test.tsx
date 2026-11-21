import { expect, it, vi } from "vitest";
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";

vi.stubGlobal("React", React);
import { AdminFitPage, AdminScroll } from "./AdminFit";

it("a fit page is a full-height column that can shrink, so a child can scroll inside it", () => {
  const html = renderToStaticMarkup(<AdminFitPage>hello</AdminFitPage>);
  expect(html).toMatch(/class="[^"]*\bflex\b[^"]*\bh-full\b[^"]*\bmin-h-0\b[^"]*\bflex-col\b/);
  expect(html).toContain("hello");
});

it("the scroll area takes the leftover height and scrolls on its own", () => {
  const html = renderToStaticMarkup(<AdminScroll resetKey={1} className="mt-4">rows</AdminScroll>);
  expect(html).toMatch(/class="[^"]*\bmin-h-0\b[^"]*\bflex-1\b[^"]*\boverflow-y-auto\b[^"]*\bmt-4\b/);
  expect(html).toContain("rows");
});
