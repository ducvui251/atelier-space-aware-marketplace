import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { contrastRatio } from "./contrast";
import { GLASS, glassVars } from "./stage-glass";

type Rgb = [number, number, number];
const rgb = (s: string) => s.split(" ").map(Number) as Rgb;
const blend = (top: readonly number[], bottom: readonly number[], a: number) => [0, 1, 2].map((c) => top[c] * a + bottom[c] * (1 - a)) as Rgb;
const [TINT, TEXT, INK, SUCCESS, WARNING, DANGER, POPUP] = [GLASS.tint, GLASS.text, GLASS.dimRgb, GLASS.success, GLASS.warning, GLASS.danger, GLASS.popupRgb].map(rgb);

// The work theme paints the flat ink, then a glass card (surfaceAlpha of the tint) on it, then a card inside a card.
const card = blend(TINT, INK, GLASS.surfaceAlpha);
const nested = blend(TINT, card, GLASS.surfaceAlpha);
const AA = 4.5;

describe("work theme contrast (flat ink, no photo)", () => {
  it("text, muted and subdued text read on the ink, a card and a card in a card", () => {
    for (const bg of [INK, card, nested, POPUP]) {
      expect(contrastRatio(TEXT, bg)).toBeGreaterThanOrEqual(AA);
      expect(contrastRatio(blend(TEXT, bg, GLASS.mutedAlpha), bg)).toBeGreaterThanOrEqual(AA);
      expect(contrastRatio(blend(TEXT, bg, GLASS.subduedAlpha), bg)).toBeGreaterThanOrEqual(AA);
    }
  });

  it("the three badge inks read on their own tinted fills", () => {
    for (const ink of [SUCCESS, WARNING, DANGER]) expect(contrastRatio(ink, blend(ink, card, GLASS.softAlpha))).toBeGreaterThanOrEqual(AA);
  });

  it("an input or dropdown border is 3:1 against the card it sits in (non-text contrast)", () => {
    expect(contrastRatio(blend(TINT, card, GLASS.fieldBorderAlpha), card)).toBeGreaterThanOrEqual(3);
  });

  it("a popup is a solid colour lighter than the ink, so it stands off the page without being see-through", () => {
    expect(contrastRatio(POPUP, INK)).toBeGreaterThan(1.1);
    expect(contrastRatio(blend(TINT, POPUP, GLASS.borderAlpha), POPUP)).toBeGreaterThan(1.3); // its hairline edge shows
  });

  it("the lifted accent ink reads as text on the ink, a card and a popup, and is a red apart from the ochre", () => {
    const ACCENT = rgb(GLASS.accent);
    for (const bg of [INK, card, nested, POPUP]) expect(contrastRatio(ACCENT, bg)).toBeGreaterThanOrEqual(AA);
    expect(ACCENT[1] / ACCENT[0]).toBeLessThan(0.75);
  });

  it("the lifted primary fill keeps cream text at 4.5:1 and stands off the ink as a control (3:1)", () => {
    const PRIMARY = rgb(GLASS.primary);
    expect(contrastRatio(TEXT, PRIMARY)).toBeGreaterThanOrEqual(AA);
    expect(contrastRatio(PRIMARY, INK)).toBeGreaterThanOrEqual(3);
  });

  it("danger is a red apart from the warning ochre, so Rejected never looks like Pending", () => {
    expect(DANGER[1] / DANGER[0]).toBeLessThan(0.75);
    expect(WARNING[1] / WARNING[0]).toBeGreaterThan(0.8);
  });
});

describe("work theme wiring", () => {
  const css = readFileSync(join(process.cwd(), "src/app/globals.css"), "utf8");
  const start = css.indexOf('[data-stage="work"] {');
  const block = start < 0 ? "" : css.slice(start, css.indexOf("}", start));

  it("covers what the admin screens use: oxblood as text or border takes the accent ink, as a chart mark it is cream, bare success/warning/accent tokens are remapped, opacity hovers become a glass highlight", () => {
    for (const token of ["--primary: var(--glass-primary)", "--success: var(--glass-success)", "--warning: var(--glass-warning)", "--accent-soft: var(--glass-highlight)", "--accent-foreground: var(--glass-text)"]) expect(block).toContain(token);
    expect(css).toMatch(/\[data-stage="work"\] :is\(\.text-primary, \.hover\\:text-primary:hover\)\s*\{\s*color: var\(--glass-accent\)/);
    expect(css).toMatch(/\[data-stage="work"\] :is\(\.border-primary, \.hover\\:border-primary:hover\)\s*\{\s*border-color: var\(--glass-accent\)/);
    expect(css).toMatch(/\[data-stage="work"\] \.stroke-primary\s*\{\s*stroke: var\(--glass-text\)/);
    expect(css).toMatch(/\[data-stage="work"\] \.fill-primary\s*\{\s*fill: var\(--glass-text\)/);
    expect(css).toMatch(/\[data-stage="work"\] \.fill-primary\\\/10\s*\{\s*fill: color-mix\(in srgb, var\(--glass-text\) 10%/);
    expect(css).toMatch(/\[data-stage="work"\] \.stroke-primary\\\/40\s*\{\s*stroke: color-mix\(in srgb, var\(--glass-text\) 40%/);
    // scoped: storefront pages use hover:bg-muted/NN too and must not be repainted
    expect(css).toMatch(/\[data-stage="work"\] :is\(\[class\*="hover:bg-muted\/"\], \[class\*="hover:bg-accent\/"\]\):hover\s*\{\s*background-color/);
  });

  it("emits the accent and primary inks", () => {
    const vars = glassVars();
    expect(vars["--glass-accent"]).toBe(`rgb(${GLASS.accent})`);
    expect(vars["--glass-primary"]).toBe(`rgb(${GLASS.primary})`);
  });

  it("emits the field border and danger inks", () => {
    const vars = glassVars();
    expect(vars["--glass-field-border"]).toBe(`rgb(${GLASS.tint} / ${GLASS.fieldBorderAlpha})`);
    expect(vars["--glass-danger"]).toBe(`rgb(${GLASS.danger})`);
    expect(vars["--glass-danger-soft"]).toBe(`rgb(${GLASS.danger} / ${GLASS.softAlpha})`);
  });

  it("keeps the work rules from overriding what must still win: an error border, a caller's overlay strength, hover variants", () => {
    expect(css).toMatch(/\[data-stage="work"\] :is\(input, textarea, select\):not\([^)]*\.border-destructive\)/);
    const overlay = /\.modal-overlay \{([^}]*)\}/.exec(css)?.[1] ?? "";
    expect(overlay).not.toMatch(/--overlay\s*:/); // declared outside the utilities layer it would beat [--overlay:30%]
    expect(overlay).toContain("var(--overlay, 40%)");
    expect(css).not.toContain('[data-stage="work"] [class*="bg-muted/"]'); // would also catch hover:bg-muted/40
  });

  it("is flat ink with dark controls, errors in the danger ink and no backdrop-filter in its own rules", () => {
    expect(block).toContain("background-color: var(--glass-ink)");
    expect(block).toContain("color-scheme: dark");
    expect(block).toContain("--destructive: var(--glass-danger)");
    expect(css.slice(start)).not.toMatch(/backdrop-filter/);
  });

  it("paints popups and dialogs solid and dims the page behind a dialog with ink, not cream", () => {
    const popup = /\[data-stage="work"\] :is\(\[role="menu"\][^{]*\{([^}]*)\}/.exec(css)?.[1] ?? "";
    expect(popup).toContain("background-color: var(--glass-popup)");
    expect(popup).toContain("box-shadow");
    expect(css).toMatch(/\[data-stage="work"\] \.modal-overlay \{[^}]*background-color: rgb\(0 0 0 \/ 0\.6\)/);
  });

  it("themes with var(--glass-*) only", () => {
    const tokens = block.split(";").filter((decl) => decl.trim().startsWith("--"));
    expect(tokens.length).toBeGreaterThan(10);
    for (const decl of tokens) {
      // the text selection is the one token that is the brand colour, as in the photo glass
      const expected = decl.trim().startsWith("--selection") ? /^var\(--primary\)$/ : /^var\(--glass-[\w-]+\)$/;
      expect(decl.split(":")[1].trim()).toMatch(expected);
    }
  });
});
