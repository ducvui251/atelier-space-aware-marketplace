import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  AUTOPLAY_MS,
  CARD_SIZE,
  DISCOVER_SECTION,
  NO_HOLD,
  TITLE_LINES,
  TITLE_LINE_REM,
  TITLE_PAD_REM,
  TITLE_STRIP_REM,
  ZONE_INSET_REM,
  holdAfter,
  isHeld,
  nextIndex,
  shouldAutoplay,
  type Hold,
  type HoldEvent,
} from "./carousel";

describe("nextIndex", () => {
  it("wraps in both directions", () => {
    expect(nextIndex(2, 3, 1)).toBe(0);
    expect(nextIndex(0, 3, -1)).toBe(2);
    expect(nextIndex(0, 3, 1)).toBe(1);
    expect(nextIndex(1, 3, -1)).toBe(0);
  });

  it("stays on 0 when there is nothing to move to", () => {
    expect(nextIndex(0, 1, 1)).toBe(0);
    expect(nextIndex(0, 1, -1)).toBe(0);
    expect(nextIndex(0, 0, 1)).toBe(0);
  });
});

describe("shouldAutoplay", () => {
  const running = { count: 3, paused: false, hidden: false, reducedMotion: false, saveData: false };

  it("runs with two or more slides and nothing in the way", () => {
    expect(shouldAutoplay(running)).toBe(true);
    expect(shouldAutoplay({ ...running, count: 2 })).toBe(true);
  });

  it.each([
    ["one slide", { count: 1 }],
    ["no slides", { count: 0 }],
    ["paused (keyboard focus)", { paused: true }],
    ["a hidden tab", { hidden: true }],
    ["reduced motion", { reducedMotion: true }],
    ["data saver", { saveData: true }],
  ])("stops for %s", (_name, change) => {
    expect(shouldAutoplay({ ...running, ...change })).toBe(false);
  });

  it("changes slides every 2 seconds", () => {
    expect(AUTOPLAY_MS).toBe(2000);
  });
});

describe("what holds the carousel still", () => {
  const run = (...events: HoldEvent[]): Hold => events.reduce(holdAfter, NO_HOLD);

  it("only keyboard focus holds it, until focus leaves", () => {
    expect(isHeld(NO_HOLD)).toBe(false);
    expect(isHeld(run({ type: "focus", focusVisible: true }))).toBe(true);
    expect(isHeld(run({ type: "focus", focusVisible: true }, { type: "blur" }))).toBe(false);
  });

  it("a mouse resting on the card does not hold it (it must look alive, also right after a click)", () => {
    for (const pointerType of ["mouse", "touch", "pen"]) {
      for (const type of ["enter", "leave"]) {
        // pointer events are no longer part of the model: whatever arrives, the state stays as it was
        expect(holdAfter(NO_HOLD, { type, pointerType } as unknown as HoldEvent)).toEqual(NO_HOLD);
      }
    }
  });

  it("clicking a zone (focus without focus-visible) never leaves it held", () => {
    expect(isHeld(run({ type: "focus", focusVisible: false }))).toBe(false);
    // keyboard focus, then a mouse click on the other zone: the click's focus clears the keyboard hold
    expect(isHeld(run({ type: "focus", focusVisible: true }, { type: "focus", focusVisible: false }))).toBe(false);
  });
});

describe("the title strip stays the link", () => {
  const css = readFileSync(fileURLToPath(new URL("../../app/globals.css", import.meta.url)), "utf8");

  it("the step zones stop above the whole title block: its padding plus its clamped lines", () => {
    expect(TITLE_STRIP_REM).toBeCloseTo(TITLE_PAD_REM + TITLE_LINES * TITLE_LINE_REM, 5);
    expect(ZONE_INSET_REM).toBeGreaterThanOrEqual(TITLE_STRIP_REM);
    expect(ZONE_INSET_REM).toBeLessThan(TITLE_STRIP_REM + 1); // and not much more, or the zones would lose their height
  });

  it("a title line is as tall as text-h2 gets (globals.css: the clamp's cap times its line-height)", () => {
    const cap = Number(css.match(/--text-h2:\s*clamp\([^)]*,\s*([\d.]+)rem\)/)?.[1]);
    const lineHeight = Number(css.match(/--text-h2--line-height:\s*([\d.]+)/)?.[1]);
    expect(cap).toBeGreaterThan(0);
    expect(lineHeight).toBeGreaterThan(0);
    expect(TITLE_LINE_REM).toBeGreaterThanOrEqual(cap * lineHeight);
  });
});

describe("Discover on desktop", () => {
  it("is one viewport tall with no section padding, so the card (viewport minus 8rem) fits whole under the header", () => {
    expect(DISCOVER_SECTION).toContain("lg:min-h-[calc(100svh-4rem)]");
    expect(DISCOVER_SECTION).toContain("lg:py-0");
    expect(CARD_SIZE).toContain("lg:h-[clamp(32.5rem,calc(100svh-8rem),64rem)]");
  });
});
