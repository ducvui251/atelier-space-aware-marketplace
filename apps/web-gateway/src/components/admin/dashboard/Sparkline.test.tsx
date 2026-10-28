import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { sparklinePoints } from "@/lib/admin-dashboard";
import { Sparkline } from "./Sparkline";

beforeEach(() => vi.stubGlobal("React", React));

describe("Sparkline", () => {
  it("is decorative: the number beside it carries the meaning", () => {
    expect(renderToStaticMarkup(<Sparkline values={[1, 3, 2]} />)).toContain('aria-hidden="true"');
  });

  it("draws the polyline for its values", () => {
    expect(renderToStaticMarkup(<Sparkline values={[1, 3, 2]} />)).toContain(`points="${sparklinePoints([1, 3, 2], 112, 28)}"`);
  });

  it("draws nothing for fewer than two values", () => {
    expect(renderToStaticMarkup(<Sparkline values={[4]} />)).toBe("");
  });
});
