import { expect, it, vi } from "vitest";
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";

vi.stubGlobal("React", React);
import { ExhibitionCategories } from "./ExhibitionCategories";

const categories = [
  { id: "curated-exhibitions", label: "Curated Exhibitions", count: 11, panel: <p>curated grid</p> },
  { id: "group-exhibitions", label: "Group Exhibitions", count: 2, panel: <p>group grid</p> },
];

it("is one switch with a count on each choice, the first one picked", () => {
  const html = renderToStaticMarkup(<ExhibitionCategories categories={categories} />);
  expect(html).toContain('aria-label="Exhibition categories"');
  expect(html).toMatch(/aria-pressed="true"[^>]*>Curated Exhibitions<span[^>]*>11</);
  expect(html).toMatch(/aria-pressed="false"[^>]*>Group Exhibitions<span[^>]*>2</);
});

it("shows one panel at a time (the others stay in the page, hidden)", () => {
  const html = renderToStaticMarkup(<ExhibitionCategories categories={categories} />);
  expect(html).toMatch(/<section id="curated-exhibitions"(?![^>]*hidden)/);
  expect(html).toMatch(/<section id="group-exhibitions"[^>]*hidden/);
  expect(html).toContain("group grid");
});

it("does not repeat a category name as a visible heading under the switch", () => {
  const html = renderToStaticMarkup(<ExhibitionCategories categories={categories} />);
  expect(html).toMatch(/<h2[^>]*sr-only[^>]*>Curated Exhibitions \(11\)<\/h2>/);
});
