import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { REVEAL, REVEAL_SELECTORS, onScreen, revealDelayMs, revealTargets } from "./reveal";

it("staggers blocks by 90 ms (cap 360) and items by 40 ms (cap 320) after their base", () => {
  expect(revealDelayMs("block", 0)).toBe(0);
  expect(revealDelayMs("block", 1)).toBe(90);
  expect(revealDelayMs("block", 9)).toBe(360);
  expect(revealDelayMs("item", 1)).toBe(40);
  expect(revealDelayMs("item", 20)).toBe(320);
  expect(revealDelayMs("item", 2, 180)).toBe(260);
  expect(revealDelayMs("item", -3, 180)).toBe(180);
  expect(revealDelayMs("block", -1)).toBe(0);
});

it("only what is off screen when the hook runs is hidden", () => {
  expect(onScreen({ top: 0, bottom: 10 }, 800)).toBe(true);
  expect(onScreen({ top: -200, bottom: 1 }, 800)).toBe(true); // a sliver still shows
  expect(onScreen({ top: 800, bottom: 1200 }, 800)).toBe(false); // starts at the fold: the sheet under the hero
  expect(onScreen({ top: -400, bottom: 0 }, 800)).toBe(false); // scrolled past
  expect(onScreen({ top: 0, bottom: 0 }, 800)).toBe(false); // display: none
});

// No jsdom here: a tiny tree whose nodes say which REVEAL_SELECTORS they match, with querySelectorAll in document order.
type Kind = keyof typeof REVEAL_SELECTORS;
type Node = { name: string; kinds: Kind[]; children: Node[]; parentElement: Node | null; matches: (sel: string) => boolean };
const el = (name: string, kinds: Kind[] = [], children: Node[] = []): Node => {
  const n: Node = { name, kinds, children, parentElement: null, matches: (sel) => kinds.some((k) => REVEAL_SELECTORS[k] === sel) };
  for (const c of children) c.parentElement = n;
  return n;
};
const root = (...children: Node[]) => {
  const all = (n: Node): Node[] => n.children.flatMap((c) => [c, ...all(c)]);
  const r = el("root", [], children);
  return { querySelectorAll: (sel: string) => all(r).filter((n) => sel.split(",").some((s) => n.matches(s))) } as unknown as ParentNode;
};

describe("revealTargets", () => {
  // Home-like section, an Exhibitions-like page (a <section> that is a container's child) and an Artworks-like block
  // whose grid sits deeper inside it.
  const tree = root(
    el("bare section", ["section"], [el("h2")]),
    el("home section", ["section"], [
      el("container", [], [
        el("header", ["block"]),
        el("chips", ["block"]),
        el("grid", ["block"], [el("card 1", ["item"]), el("card 2", ["item"]), el("card 3", ["item"])]),
      ]),
    ]),
    el("page", [], [
      el("intro", ["section", "block"], [el("h1")]),
      el("filters and results", ["block"], [el("results", [], [el("grid 2", [], [el("work 1", ["item"]), el("work 2", ["item"])])])]),
    ]),
  );
  const got = revealTargets(tree).map(({ el, kind, delay }) => [(el as unknown as Node).name, kind, delay]);

  it("returns the leaves in document order, items timed after their block, wrappers only timing", () => {
    expect(got).toEqual([
      ["bare section", "section", 0],
      ["header", "block", 0],
      ["chips", "block", 90],
      ["card 1", "item", 180], // the grid is block 2: its cards start at 180 ms
      ["card 2", "item", 220],
      ["card 3", "item", 260],
      ["intro", "block", 0],
      ["work 1", "item", 90], // base = the enclosing block, however deep the grid sits
      ["work 2", "item", 130],
    ]);
  });

  it("never returns an element twice", () => {
    expect(new Set(got.map(([name]) => name)).size).toBe(got.length);
  });
});

describe("the reveal CSS", () => {
  const css = readFileSync(join(process.cwd(), "src/app/globals.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
  const motion = /@media screen and \(prefers-reduced-motion: no-preference\) \{([\s\S]*?)\n\}/.exec(css)?.[1] ?? ""; // never in print

  it("uses the REVEAL numbers", () => {
    expect(motion).toContain(`translateY(${REVEAL.rise}px)`);
    expect(motion).toContain(`blur(${REVEAL.blurPx}px)`);
    expect(motion).toContain(`${REVEAL.durationMs}ms`);
    expect(motion).toContain(`${REVEAL.imageMs}ms`);
    expect(motion).toContain(`+ ${REVEAL.imageLagMs}ms`);
    expect(motion).toContain(`scale(${REVEAL.imageScale})`);
    expect(motion).toContain("clip-path: inset(0 0 100% 0)");
    // the curtain ends on a shape (none is not animatable and would snap)
    expect(motion).toMatch(/\[data-reveal="in"\] img \{[^}]*clip-path: inset\(0\);/);
  });

  it("shows a revealing element at once when it holds keyboard focus", () => {
    expect(motion).toMatch(/\[data-reveal\]:focus-within \{[^}]*opacity: 1;[^}]*filter: none;[^}]*transition: none;/);
    expect(motion).toMatch(/\[data-reveal\]:focus-within img \{[^}]*clip-path: none;/);
  });

  it("hides only with motion allowed, only on the sheet and never in skip mode", () => {
    const hiding = css.replace(motion, "");
    expect(hiding).not.toMatch(/\[data-reveal="pending"\]/); // reduced motion and no JS: nothing is ever hidden
    const states = [...motion.matchAll(/[^{}]*\[data-reveal="(pending|in)"\][^{]*\{/g)].map(([sel]) => sel.trim());
    expect(states).toHaveLength(4); // the block and its pictures, pending and in
    for (const sel of states) expect(sel).toMatch(/^#stage-content:not\(\[data-reveal-skip\]\) /);
    expect(motion).toMatch(/\[data-reveal-skip\] \[data-reveal\],\s*\[data-reveal-skip\] \[data-reveal\] img \{\s*transition: none;/);
  });
});
