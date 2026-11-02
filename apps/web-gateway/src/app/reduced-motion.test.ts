import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vitest";

const css = readFileSync(join(process.cwd(), "src/app/globals.css"), "utf8");
// the catch-all rule of the reduced-motion block (the one that selects *, ::before and ::after)
const block = /@media \(prefers-reduced-motion: reduce\) \{\s*\*,\s*\*::before,\s*\*::after \{([^}]*)\}/.exec(css)?.[1] ?? "";

it("has a reduced-motion rule that ends animations at once", () => {
  expect(block).toMatch(/animation-duration:\s*0\.001ms\s*!important/);
  expect(block).toMatch(/animation-iteration-count:\s*1\s*!important/);
});

it("keeps colour, opacity and shadow transitions, so hover, focus and pressed feedback still tell the user something happened", () => {
  const properties = /transition-property:\s*([^;]*?)\s*!important/.exec(block)?.[1] ?? "";
  for (const kept of ["color", "background-color", "border-color", "opacity", "box-shadow"]) expect(properties.split(/,\s*/)).toContain(kept);
});

it("drops anything that moves, scales, blurs or clips under reduced motion, and no longer zeroes every transition", () => {
  const properties = /transition-property:\s*([^;]*?)\s*!important/.exec(block)?.[1] ?? "";
  for (const moving of ["transform", "filter", "clip-path", "width", "height", "all"]) expect(properties.split(/,\s*/)).not.toContain(moving);
  expect(block).not.toMatch(/transition-duration/);
});
