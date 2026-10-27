import { expect, it, vi } from "vitest";
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";

vi.stubGlobal("React", React);
import { OrderFilterBar } from "./OrderFilterBar";

const counts = { all: 9, awaiting: 2, toShip: 0, completed: 4, cancelled: 0, reported: 1 };
const html = renderToStaticMarkup(<OrderFilterBar counts={counts} value="completed" onChange={() => {}} />);

it("is a tablist with the six labelled chips and counts (shipped orders are Completed now)", () => {
  expect(html).toContain('role="tablist"');
  for (const label of ["All", "Awaiting payment", "To ship", "Completed", "Cancelled", "Reported"]) {
    expect(html).toContain(label);
  }
  expect(html.match(/role="tab"/g)).toHaveLength(6);
  expect(html).not.toContain("Shipped");
  expect(html).toMatch(/Awaiting payment[\s\S]*?>2</);
  expect(html).toMatch(/Reported[\s\S]*?>1</);
});

it("marks only the active chip as selected", () => {
  expect(html.match(/aria-selected="true"/g)).toHaveLength(1);
  expect(html).toMatch(/aria-selected="true"[^>]*>[\s\S]*?Completed/);
  expect(html.match(/aria-selected="false"/g)).toHaveLength(5);
});

it("keeps zero-count chips visible", () => {
  expect(html).toContain("To ship");
  expect(html).toContain("Cancelled");
});
