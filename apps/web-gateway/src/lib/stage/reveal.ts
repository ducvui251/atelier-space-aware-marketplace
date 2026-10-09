/**
 * The Ferrari-style reveal of the stage sheet: each block arrives as a blurred shadow sliding up into focus, one after
 * another, and the pictures inside are uncovered top-down like a curtain. One time per element (rulings R3, R5);
 * use-reveal.ts drives it, globals.css draws it with these numbers (reveal.test.ts checks they match).
 */
export const REVEAL = {
  rise: 40,
  blurPx: 12,
  durationMs: 800,
  blockStaggerMs: 90,
  blockCapMs: 360,
  itemStaggerMs: 40,
  itemCapMs: 320,
  imageMs: 900, // the curtain wipe
  imageLagMs: 100, // after its block starts
  imageScale: 1.06,
} as const;

export function revealDelayMs(kind: "block" | "item", index: number, base = 0): number {
  const [step, cap] = kind === "block" ? [REVEAL.blockStaggerMs, REVEAL.blockCapMs] : [REVEAL.itemStaggerMs, REVEAL.itemCapMs];
  return base + Math.min(Math.max(index, 0) * step, cap);
}

/** Sections; blocks = a page container's children (header, chips row, grid); items = the children of a Grid. */
export const REVEAL_SELECTORS = {
  section: "section",
  block: ".container-page > *",
  item: "[data-reveal-stagger] > *",
};
const FIRST_MATCH = ["item", "block", "section"] as const; // a <section> inside a container is one of its blocks

/** Element still shows on screen (display: none has an empty rect, so it counts as off). */
export const onScreen = ({ top, bottom }: { top: number; bottom: number }, vh: number) => top < vh && bottom > 0;

/**
 * What animates, in document order: only the leaves. A target holding other targets (a section with its blocks, a
 * block with a grid in it) only times them: animating it too would double the blur and the slide, and its opacity
 * would cut the glass cards inside off from the photo behind them (a backdrop root).
 */
export function revealTargets(root: ParentNode) {
  const els = [...root.querySelectorAll(Object.values(REVEAL_SELECTORS).join(","))];
  const kinds = new Map(els.map((el) => [el, FIRST_MATCH.find((k) => el.matches(REVEAL_SELECTORS[k]))!]));
  const delays = new Map<Element, number>();
  const counts = new Map<Element | null, number>(); // index among siblings
  const wrappers = new Set<Element>();
  for (const el of els) {
    const kind = kinds.get(el)!;
    let block: Element | undefined; // the nearest one: its delay is the base of the items inside
    for (let p = el.parentElement; p; p = p.parentElement) {
      if (!kinds.has(p)) continue;
      wrappers.add(p);
      if (!block && kinds.get(p) === "block") block = p;
    }
    const i = counts.get(el.parentElement) ?? 0;
    counts.set(el.parentElement, i + 1);
    delays.set(el, kind === "section" ? 0 : revealDelayMs(kind, i, kind === "item" && block ? delays.get(block) : 0));
  }
  return els.filter((el) => !wrappers.has(el)).map((el) => ({ el, kind: kinds.get(el)!, delay: delays.get(el)! }));
}
