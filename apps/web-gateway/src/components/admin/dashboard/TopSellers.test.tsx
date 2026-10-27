import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AdminStats } from "@atelier/contracts";
import { TopSellers, TopSellersList } from "./TopSellers";

beforeEach(() => vi.stubGlobal("React", React));

type Sellers = NonNullable<AdminStats["topSellers"]>;
const data: Sellers = {
  currency: "USD",
  from: "2026-09-28",
  to: "2026-10-27",
  artists: [
    { artistId: "p1", name: "Maria Wood", revenue: 2000, orders: 4 },
    { artistId: "p2", name: "Noor", revenue: 500, orders: 1 },
  ],
  artworks: [{ artworkId: "a1", title: "A very long title that must be cut to one line", artistName: "Maria Wood", revenue: 1200, orders: 2 }],
};

describe("TopSellersList", () => {
  it("lists artists with the top row full width and the others in proportion", () => {
    const html = renderToStaticMarkup(<TopSellersList mode="artists" data={data} />);
    expect(html).toContain("Maria Wood");
    expect(html).toContain("width:100%");
    expect(html).toContain("width:25%");
    expect(html).toContain("$2,000");
    expect(html).toContain("4 orders");
    expect(html).toContain("1 order<");
  });

  it("lists artworks with their artist, cut to one line with the full title on hover", () => {
    const html = renderToStaticMarkup(<TopSellersList mode="artworks" data={data} />);
    expect(html).toContain("truncate");
    expect(html).toContain('title="A very long title that must be cut to one line"');
    expect(html).toContain("by Maria Wood");
  });

  it("says plainly when nothing sold", () => {
    const empty = renderToStaticMarkup(<TopSellersList mode="artists" data={{ ...data, artists: [] }} />);
    expect(empty).toContain("No sales in the last 30 days");
  });
});

describe("TopSellers", () => {
  it("starts on artists, with the switch exposed as pressed buttons and a link to paid orders", () => {
    const html = renderToStaticMarkup(<TopSellers data={data} />);
    expect(html).toMatch(/aria-pressed="true"[^>]*>Artists/);
    expect(html).toMatch(/aria-pressed="false"[^>]*>Artworks/);
    expect(html).toContain('href="/admin/orders?status=paid"');
    expect(html).toMatch(/<a [^>]*min-h-11[^>]*href="\/admin\/orders\?status=paid"|<a [^>]*href="\/admin\/orders\?status=paid"[^>]*min-h-11/);
  });

  it("says when the figures could not be loaded", () => {
    expect(renderToStaticMarkup(<TopSellers data={null} />)).toContain("load top sellers");
  });
});
