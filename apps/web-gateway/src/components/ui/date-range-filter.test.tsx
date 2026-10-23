import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, expect, it, vi } from "vitest";
import { DateRangeFilter } from "./date-range-filter";

beforeEach(() => vi.stubGlobal("React", React));

const state = (preset: "all" | "7" | "custom", custom = { from: "", to: "" }) => ({
  preset, setPreset: () => {}, custom, setCustom: () => {}, from: custom.from, to: custom.to,
});

it("looks like the catalog filters: an eyebrow label over a full-size rounded select", () => {
  const html = renderToStaticMarkup(<DateRangeFilter {...state("all")} />);
  expect(html).toContain('<span class="eyebrow">Date range</span>');
  expect(html).toMatch(/<button[^>]*aria-label="Date range"[^>]*class="[^"]*rounded-full[^"]*h-11/);
  expect(html).toContain("All time");
  expect(html).not.toContain('type="date"');
});

it("shows From and To as labelled fields of the same size when the range is custom", () => {
  const html = renderToStaticMarkup(<DateRangeFilter {...state("custom", { from: "2026-09-16", to: "2026-10-01" })} />);
  expect(html).toContain('<span class="eyebrow">From</span>');
  expect(html).toContain('<span class="eyebrow">To</span>');
  const inputs = html.match(/<input[^>]*type="date"[^>]*>/g) ?? [];
  expect(inputs).toHaveLength(2);
  for (const input of inputs) expect(input).toMatch(/class="[^"]*h-11[^"]*rounded-full|class="[^"]*rounded-full[^"]*h-11/);
  expect(html).toContain('value="2026-09-16"');
  expect(html).toMatch(/<input[^>]*max="2026-10-01"/); // From cannot pass To
  expect(html).toMatch(/<input[^>]*min="2026-09-16"/); // To cannot precede From
  expect(html).not.toContain(">to<");
});
