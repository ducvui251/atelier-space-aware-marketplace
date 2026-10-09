/** One colour stop of a scrim gradient: alpha of the scrim colour, at a position in % along the gradient line. */
type Stop = { alpha: number; at: number };

/**
 * The dark gradient between the photo and the hero copy. Single source: Stage.tsx sets SCRIM_VARS on the
 * element, globals.css only arranges them, and contrast.test.ts measures the real photos with scrimAlphaAt.
 */
export const SCRIM_STOPS = {
  rgb: [14, 9, 6],
  // `to top`: 0% is the bottom edge
  foot: { alpha: 0.88, at: 0 },
  mid: { alpha: 0.55, at: 50 },
  clear: { alpha: 0, at: 68 },
  // `to bottom`: 0% is the top edge
  head: { alpha: 0.45, at: 0 },
  headClear: { alpha: 0, at: 22 },
} as const;

const { rgb, foot, mid, clear, head, headClear } = SCRIM_STOPS;
const css = ({ alpha, at }: Stop) => `rgb(${rgb.join(" ")} / ${alpha}) ${at}%`;

export const SCRIM_VARS = {
  "--scrim-foot": css(foot),
  "--scrim-mid": css(mid),
  "--scrim-clear": css(clear),
  "--scrim-head": css(head),
  "--scrim-head-clear": css(headClear),
};

/** Alpha of a linear gradient at `pct` along its line (flat beyond the first and last stop, like CSS). */
function ramp(stops: readonly Stop[], pct: number): number {
  const i = stops.findIndex((s) => pct <= s.at);
  if (i < 0) return stops[stops.length - 1].alpha;
  if (i === 0) return stops[0].alpha;
  const [a, b] = [stops[i - 1], stops[i]];
  return a.alpha + ((b.alpha - a.alpha) * (pct - a.at)) / (b.at - a.at);
}

/** Alpha of the composed scrim (foot gradient over head gradient) at a height, 0 = top edge, 1 = bottom edge. */
export function scrimAlphaAt(yFromTopFraction: number): number {
  const y = yFromTopFraction;
  return 1 - (1 - ramp([foot, mid, clear], (1 - y) * 100)) * (1 - ramp([head, headClear], y * 100));
}
