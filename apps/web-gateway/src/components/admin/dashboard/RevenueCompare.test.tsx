import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { TrendPoint } from "@atelier/contracts";
import { RevenueCompareView } from "./RevenueCompare";

beforeEach(() => vi.stubGlobal("React", React));

const days = (n: number, amount: (i: number) => number, start = 1): TrendPoint[] =>
  Array.from({ length: n }, (_, i) => ({ period: `2026-10-${String(start + i).padStart(2, "0")}`, amount: amount(i), orders: 1 }));

const view = (props: Partial<React.ComponentProps<typeof RevenueCompareView>> = {}) =>
  renderToStaticMarkup(<RevenueCompareView current={days(7, (i) => 100 + i * 10)} previous={days(7, () => 100)} currency="USD" active={null} {...props} />);

describe("RevenueCompareView", () => {
  it("draws this period solid and the previous period dashed", () => {
    const html = view();
    expect(html.match(/<polyline/g)).toHaveLength(2);
    expect(html.match(/stroke-dasharray/g)).toHaveLength(1);
  });

  it("describes the chart in words, with the change against the previous period", () => {
    const html = view();
    expect(html).toContain('role="img"');
    expect(html).toMatch(/aria-label="[^"]*\$910[^"]*up 30%[^"]*previous 7 days/);
  });

  it("has a screen-reader table with one row per day", () => {
    const html = view();
    expect(html).toContain("sr-only");
    expect(html.match(/<tr>/g)?.length).toBe(8);
  });

  it("says so when nothing was sold in either period", () => {
    const html = view({ current: days(7, () => 0), previous: days(7, () => 0) });
    expect(html).toContain("No revenue recorded in the last 7 days");
    expect(html).not.toContain("<polyline");
  });

  it("handles a previous period with no sales without dividing by zero", () => {
    const html = view({ previous: days(7, () => 0) });
    expect(html).not.toContain("NaN");
    expect(html).not.toContain("Infinity");
    expect(html).toContain("no sales in the previous 7 days");
  });

  it("shows a tooltip for the inspected day and announces it to screen readers", () => {
    const html = view({ active: 2 });
    expect(html).toContain("Oct 3");
    expect(html).toMatch(/role="status"[^>]*aria-live="polite"[^>]*>Oct 3: \$120, before \$100/);
    expect(view()).toMatch(/role="status"[^>]*aria-live="polite"[^>]*><\/p>/);
  });
});
