import type { ArchBox } from "./stage-rooms";

export type Shot = {
  scale: number;
  translateXPct: number;
  translateYPct: number;
  wallOpacity: number;
  bloom: number;
  bloomSizePct: number;
  settle: number;
  /** Motion blur of the layers, px; 0 outside a rush. */
  blurPx: number;
};

const clamp = (x: number) => Math.min(1, Math.max(0, x));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const easeInOutSine = (x: number) => -(Math.cos(Math.PI * x) - 1) / 2;
const smoothstep = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};

/**
 * The camera shot through an arch: t=0 is standing in the outer room, t=1 is arrived in the
 * next one. The dolly runs over t 0..0.78, then the arrival settles. Translate values are
 * percentages of the frame's own size.
 */
// Peak blur of the rooms flown through in a rush: heavy enough that only the first and the last room are readable.
const RUSH_BLUR_PX = 22;

/**
 * `rush` = this hop is one of `n` back-to-back hops of a jump over several rooms; `g` is how far the whole jump has
 * gone (0..1). Constant speed, no settle, and blur that is 0 in the first and last room and heavy in between.
 */
export function shot(arch: ArchBox, t: number, opts: { hasInner?: boolean; rush?: { g: number; n: number } } = {}): Shot {
  const { hasInner = true, rush } = opts;
  const k = clamp(t);
  // A rush is one hop of a fast fly-through over several rooms: constant speed (no stop in each room), no settle, motion blur.
  const z = rush ? clamp(k / 0.9) : easeInOutSine(clamp(k / 0.78));
  const g = rush ? clamp(rush.g) : 0;
  const edge = rush ? Math.min(smoothstep(0, 1 / rush.n, g), smoothstep(1, 1 - 1 / rush.n, g)) : 0;
  return {
    scale: (1 / arch.h) ** z,
    translateXPct: (0.5 - arch.cx) * 100 * z,
    translateYPct: (0.5 - arch.cy) * 100 * z,
    wallOpacity: hasInner ? 1 - smoothstep(0.8, 1, z) : 1,
    bloom: hasInner ? smoothstep(0.35, 0.8, z) * (1 - smoothstep(0.86, 1, z)) * 0.75 : 0,
    bloomSizePct: lerp(10, 70, z),
    settle: rush ? 1 : 1 + 0.035 * (1 - smoothstep(0.78, 1, k)),
    blurPx: RUSH_BLUR_PX * edge,
  };
}
