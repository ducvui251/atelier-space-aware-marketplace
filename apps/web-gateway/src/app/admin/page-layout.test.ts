import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const page = readFileSync(join(__dirname, "page.tsx"), "utf8");

describe("admin overview layout", () => {
  it("no longer renders the four status boxes", () => {
    expect(page).not.toContain("StatusBreakdown");
    expect(page).not.toContain("STATUS_STYLE");
  });

  it("is built from the dashboard blocks", () => {
    for (const block of ["KpiTile", "RevenueCompare", "TopSellers", "AttentionQueue", "PlatformHealth"]) expect(page).toContain(block);
  });
});
