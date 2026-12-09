import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { PagedExhibitionGrid } from "./PagedExhibitionGrid";

const cards = (count: number) => Array.from({ length: count }, (_, index) => <article key={index}>card {index + 1}</article>);

describe("PagedExhibitionGrid", () => {
  it("shows the first 12 cards and a page control when a section has more", () => {
    const html = renderToStaticMarkup(<PagedExhibitionGrid cards={cards(13)} label="Curated Exhibitions pages" />);
    expect(html).toContain("card 12");
    expect(html).not.toContain("card 13");
    expect(html).toContain('aria-label="Curated Exhibitions pages"');
    expect(html).toContain('aria-label="Page 2"');
  });

  it("shows no page control when everything fits on one page", () => {
    const html = renderToStaticMarkup(<PagedExhibitionGrid cards={cards(12)} label="Group Exhibitions pages" />);
    expect(html).toContain("card 12");
    expect(html).not.toContain("<nav");
  });
});
