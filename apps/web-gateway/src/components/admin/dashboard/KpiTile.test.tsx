import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { KpiTile } from "./KpiTile";

beforeEach(() => vi.stubGlobal("React", React));

const tile = (props: Partial<React.ComponentProps<typeof KpiTile>> = {}) =>
  renderToStaticMarkup(<KpiTile label="Revenue · 30 days" value="$12,400" delta={{ text: "18%", arrow: "up", good: true }} spark={[1, 2, 3]} {...props} />);

describe("KpiTile", () => {
  it("shows the label and the value", () => {
    const html = tile();
    expect(html).toContain("Revenue · 30 days");
    expect(html).toContain("$12,400");
  });

  it("says the direction in words as well as with an icon, so colour is never the only signal", () => {
    const html = tile();
    expect(html).toContain("18%");
    expect(html).toContain("<svg");
    expect(html).toMatch(/sr-only[^>]*>Up /);
    expect(tile({ delta: { text: "4%", arrow: "down", good: false } })).toMatch(/sr-only[^>]*>Down /);
    expect(tile({ delta: { text: "—", arrow: "flat", good: null } })).toMatch(/sr-only[^>]*>No change/);
  });

  it("renders no delta when there is none, and a note when given", () => {
    expect(tile({ delta: null })).not.toContain("vs previous");
    expect(tile({ note: "Awaiting payment $90" })).toContain("Awaiting payment $90");
  });

  it("links the whole tile when it has a destination", () => {
    const html = tile({ href: "/admin/orders?status=paid" });
    expect(html).toContain('href="/admin/orders?status=paid"');
    expect(html).toContain("focus-ring");
  });
});
