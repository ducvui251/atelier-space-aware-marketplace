import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { GLASS, dimOpacity, dimStyles, glassVars } from "./stage-glass";
import { SCRIM_STOPS } from "./stage-scrim";

describe("dimOpacity", () => {
  it("is clear until 15% of the hero, full from 90%, linear between", () => {
    expect(dimOpacity(0, 800)).toBe(0);
    expect(dimOpacity(120, 800)).toBe(0);
    expect(dimOpacity(800 * 0.15 + (800 * 0.75) / 2, 800)).toBeCloseTo(0.5, 9);
    expect(dimOpacity(720, 800)).toBe(1);
    expect(dimOpacity(5000, 800)).toBe(1);
  });

  it("is full without a hero and never NaN for overscroll", () => {
    expect(dimOpacity(100, 0)).toBe(1);
    expect(dimOpacity(-50, 800)).toBe(0);
    expect(Number.isNaN(dimOpacity(-50, 0))).toBe(false);
  });
});

describe("dimStyles", () => {
  it("hands the hero scrim over to the dim (scrim at full strength in the hero)", () => {
    expect(dimStyles(0)).toEqual({ dim: 0, scrim: 1 });
    expect(dimStyles(1)).toEqual({ dim: 1, scrim: 0 });
    expect(dimStyles(0.5)).toEqual({ dim: 0.5, scrim: 0.5 });
  });
});

describe("glassVars", () => {
  const vars = glassVars();
  const tint = (a: number) => `rgb(${GLASS.tint} / ${a})`;

  it("emits the warm glass material from GLASS", () => {
    expect(vars["--glass-surface"]).toBe(tint(GLASS.surfaceAlpha));
    expect(vars["--glass-border"]).toBe(tint(GLASS.borderAlpha));
    expect(vars["--glass-highlight"]).toBe(tint(GLASS.highlightAlpha));
    expect(vars["--glass-shadow"]).toContain(`inset 0 1px 0 ${tint(GLASS.highlightAlpha)}`);
    expect(vars["--glass-blur"]).toBe(`${GLASS.blurPx}px`);
    expect(vars["--glass-saturate"]).toBe(String(GLASS.saturate));
    expect(vars["--glass-photo-blur"]).toBe(`${GLASS.photoBlurPx}px`);
    expect(vars["--glass-header-blur"]).toBe(`${GLASS.headerBlurPx}px`);
    expect(vars["--glass-dim-alpha"]).toBe(String(GLASS.dimAlphaMax));
    expect(vars["--glass-text"]).toBe(`rgb(${GLASS.text})`);
    expect(vars["--glass-text-muted"]).toBe(`rgb(${GLASS.text} / ${GLASS.mutedAlpha})`);
    expect(vars["--glass-text-subdued"]).toBe(`rgb(${GLASS.text} / ${GLASS.subduedAlpha})`);
    expect(vars["--glass-header"]).toBe(`rgb(${GLASS.dimRgb} / ${GLASS.headerAlpha})`);
  });

  it("emits the inks for the glass: dark ink in the dim colour, success and warning with their badge fills", () => {
    expect(vars["--glass-ink"]).toBe(`rgb(${GLASS.dimRgb})`);
    expect(vars["--glass-success"]).toBe(`rgb(${GLASS.success})`);
    expect(vars["--glass-success-soft"]).toBe(`rgb(${GLASS.success} / ${GLASS.softAlpha})`);
    expect(vars["--glass-warning"]).toBe(`rgb(${GLASS.warning})`);
    expect(vars["--glass-warning-soft"]).toBe(`rgb(${GLASS.warning} / ${GLASS.softAlpha})`);
  });

  it("is tinted like the plaster and dims in the hero scrim's colour", () => {
    expect(GLASS.tint).toBe("255 244 230");
    expect(GLASS.text).toBe("250 246 240"); // #faf6f0, the hero copy
    expect(vars["--glass-dim-rgb"]).toBe(SCRIM_STOPS.rgb.join(" "));
    expect(vars["--glass-surface"]).toMatch(/^rgb\(255 244 230 \/ [\d.]+\)$/);
  });
});

describe("single source of the glass", () => {
  const css = readFileSync(join(process.cwd(), "src/app/globals.css"), "utf8");
  const chrome = readFileSync(join(process.cwd(), "src/components/layout/SiteChrome.tsx"), "utf8");
  const stage = readFileSync(join(process.cwd(), "src/components/stage/Stage.tsx"), "utf8");
  // every rule that themes the sheet, the footer, the sheet-mode header or the dim layer
  const rules = [...css.replace(/\/\*[\s\S]*?\*\//g, "").matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter(([, sel]) =>
    /\.stage-sheet|\.stage-footer|\.stage-dim|\[data-stage="sheet"\][^,{]*header/.test(sel),
  );
  const MATERIAL = /^(--[\w-]+|color|background.*|(-webkit-)?(backdrop-)?filter|box-shadow|border.*|outline.*)$/;

  it("themes with var(--glass-*) only: no colour, alpha or blur numbers of its own", () => {
    expect(rules.length).toBeGreaterThan(2);
    for (const [, sel, body] of rules)
      for (const decl of body.split(";")) {
        const [prop, ...rest] = decl.split(":");
        if (!MATERIAL.test(prop.trim())) continue;
        expect(rest.join(":").replace(/var\(--glass-[\w-]+\)/g, ""), `${sel.trim()} { ${decl.trim()} }`).not.toMatch(/\d|#/);
      }
    expect(css).not.toMatch(/--glass-[\w-]+\s*:/);
  });

  it("scopes the theme to live stage modes and leaves the sheet itself unpainted", () => {
    const sheet = /(^|\n)\.stage-sheet\s*\{([^}]*)\}/.exec(css)![2];
    expect(sheet).not.toMatch(/background|box-shadow/);
    // "off" (paper) must never match: a stage route whose photo failed keeps the paper look
    for (const [, sel] of rules) expect(sel).not.toMatch(/\[data-stage\]|:root/);
    expect(css).toMatch(/\.stage-dim\s*\{[^}]*background:\s*rgb\(var\(--glass-dim-rgb\) \/ var\(--glass-dim-alpha\)\)/);
  });

  it("draws the shared page backdrop from the glass tokens, with a solid dim colour while the photo loads", () => {
    expect(css).not.toContain("glass-landing-bg");
    expect(css).toMatch(/\.glass-backdrop\s*\{[^}]*background:\s*rgb\(var\(--glass-dim-rgb\)\)/);
    expect(css).toMatch(/\.glass-backdrop img\s*\{[^}]*filter:\s*blur\(var\(--glass-photo-blur\)\)/);
    expect(css).toMatch(/\.glass-backdrop::after\s*\{[^}]*background:\s*rgb\(var\(--glass-dim-rgb\) \/ var\(--glass-dim-alpha\)\)/);
  });

  it("has SiteChrome set the variables and Stage render the dim layer", () => {
    expect(chrome).toMatch(/style=\{glassVars\(\)/);
    expect(chrome).toMatch(/stage-footer/);
    expect(stage).toMatch(/className="[^"]*stage-dim"/);
    expect(stage).toMatch(/ref=\{scrim\} className="stage-fx stage-scrim"/); // the scrim's opacity follows the dim
    expect(css).not.toMatch(/\.stage-scrim\s*\{[^}]*opacity/); // no CSS opacity: the hero keeps the full scrim
    // glass on a bg-surface* class token, never on a variant such as SaveButton's hover:bg-surface
    expect(css).toContain(':is([class^="bg-surface"], [class*=" bg-surface"])');
    expect(css).not.toContain('[class*="bg-surface"]');
  });
});

describe("scroll cost guard", () => {
  const css = readFileSync(new URL("../../app/globals.css", import.meta.url), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
  const stage = readFileSync(new URL("../../components/stage/Stage.tsx", import.meta.url), "utf8");

  it("switches the per-card blur off while scrolling and Stage.tsx sets and clears the flag", () => {
    expect(css).toMatch(/html\[data-scrolling\][^{]*bg-surface[^{]*\{[^}]*backdrop-filter:\s*none/);
    expect(stage).toContain('root.dataset.scrolling = ""');
    expect(stage).toContain("delete root.dataset.scrolling");
  });
});
