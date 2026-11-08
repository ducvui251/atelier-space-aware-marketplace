/** Frames slower than this count as visible hitches. */
const LONG_FRAME_MS = 50;

export interface FrameSummary { frames: number; p50: number; p95: number; max: number; longFrames: number }

/** Nearest-rank percentiles of the given frame times, in milliseconds. */
export function summarizeFrames(deltasMs: number[]): FrameSummary {
  const n = deltasMs.length;
  if (!n) return { frames: 0, p50: 0, p95: 0, max: 0, longFrames: 0 };
  const sorted = [...deltasMs].sort((a, b) => a - b);
  const rank = (p: number) => sorted[Math.ceil(p * n) - 1];
  return { frames: n, p50: rank(0.5), p95: rank(0.95), max: sorted[n - 1], longFrames: sorted.filter((ms) => ms > LONG_FRAME_MS).length };
}

/** The viewer probe is opt-in per page load with `?perf=1`. */
export function isPerfProbeEnabled(search: string): boolean {
  return new URLSearchParams(search).get("perf") === "1";
}
