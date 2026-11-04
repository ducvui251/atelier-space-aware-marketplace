import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ChipPicker } from "./chip-picker";

beforeEach(() => vi.stubGlobal("React", React));

const noop = () => {};
const options = [{ value: "Brown", swatch: "#7a4b2a" }, { value: "Black" }, { value: "Grey" }, { value: "Beige" }];
const chips = (value: string[], max?: number) => renderToStaticMarkup(<ChipPicker label="Dominant colors" options={options} value={value} onChange={noop} max={max} />);

describe("ChipPicker", () => {
  it("shows each choice as a toggle that says whether it is picked, with its colour beside it", () => {
    const html = chips(["Brown"]);
    expect(html).toMatch(/aria-pressed="true"[^>]*>(<span[^>]*><\/span>)?Brown/);
    expect(html.match(/aria-pressed="false"/g)).toHaveLength(3);
    expect(html).toContain("background:#7a4b2a");
    expect(html).toContain('role="group" aria-label="Dominant colors"');
  });

  it("once the most allowed are picked the others are switched off, and the picked ones stay usable to let go", () => {
    const html = chips(["Brown", "Black", "Grey"], 3);
    const buttons = html.match(/<button[^>]*>/g) ?? [];
    expect(buttons).toHaveLength(4);
    const off = (button: string) => /\sdisabled=""/.test(button); // the attribute, not the disabled: class every chip carries
    expect(buttons.filter(off)).toHaveLength(1); // only Beige
    expect(buttons.find((button) => button.includes('aria-pressed="true"') && off(button))).toBeUndefined();
  });

  it("leaves everything open below the limit", () => {
    expect((chips(["Brown"], 3).match(/<button[^>]*\sdisabled=""/g) ?? []).length).toBe(0);
  });
});
