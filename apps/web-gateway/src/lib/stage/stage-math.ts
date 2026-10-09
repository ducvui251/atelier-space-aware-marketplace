import type { ArchBox } from "./stage-rooms";

export type Shot = {
  scale: number;
  translateXPct: number;
  translateYPct: number;
  wallOpacity: number;
  bloom: number;
  bloomSizePct: number;
  settle: number;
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
export function shot(arch: ArchBox, t: number, opts: { hasInner?: boolean } = {}): Shot {
  const { hasInner = true } = opts;
  const k = clamp(t);
  const z = easeInOutSine(clamp(k / 0.78));
  return {
    scale: (1 / arch.h) ** z,
    translateXPct: (0.5 - arch.cx) * 100 * z,
    translateYPct: (0.5 - arch.cy) * 100 * z,
    wallOpacity: hasInner ? 1 - smoothstep(0.8, 1, z) : 1,
    bloom: hasInner ? smoothstep(0.35, 0.8, z) * (1 - smoothstep(0.86, 1, z)) * 0.75 : 0,
    bloomSizePct: lerp(10, 70, z),
    settle: 1 + 0.035 * (1 - smoothstep(0.78, 1, k)),
  };
}
