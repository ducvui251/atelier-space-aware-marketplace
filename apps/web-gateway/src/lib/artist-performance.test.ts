import { describe, expect, it } from "vitest";
import { selectActiveRows, type PerformanceRow } from "./artist-performance";

const row = (over: Partial<PerformanceRow> & { artworkId: string }): PerformanceRow => ({ views: 0, saves: 0, salesCount: 0, revenue: 0, lastSoldAt: null, ...over });

describe("selectActiveRows", () => {
  it("drops works with no views, saves or sales and reports the unfiltered total", () => {
    const result = selectActiveRows([row({ artworkId: "a" }), row({ artworkId: "b", saves: 1 }), row({ artworkId: "c" })]);
    expect(result.rows.map((r) => r.artworkId)).toEqual(["b"]);
    expect(result.total).toBe(3);
  });
  it("keeps a work whose views are unavailable (null) when it has sales", () => {
    expect(selectActiveRows([row({ artworkId: "a", views: null, salesCount: 1, revenue: 500 })]).rows).toHaveLength(1);
  });
  it("keeps a work that only has views", () => {
    expect(selectActiveRows([row({ artworkId: "a", views: 3 })]).rows).toHaveLength(1);
  });
  it("sorts by revenue, then by latest sale, then keeps input order", () => {
    const rows = selectActiveRows([
      row({ artworkId: "low", salesCount: 1, revenue: 100, lastSoldAt: "2026-09-20T00:00:00Z" }),
      row({ artworkId: "high", salesCount: 1, revenue: 900, lastSoldAt: "2026-09-01T00:00:00Z" }),
      row({ artworkId: "tieNew", salesCount: 1, revenue: 100, lastSoldAt: "2026-09-25T00:00:00Z" }),
      row({ artworkId: "viewsOnly", views: 2 }),
    ]).rows.map((r) => r.artworkId);
    expect(rows).toEqual(["high", "tieNew", "low", "viewsOnly"]);
  });
  it("returns an empty list for no input", () => {
    expect(selectActiveRows([])).toEqual({ rows: [], total: 0 });
  });
});
