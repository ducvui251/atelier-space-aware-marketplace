import * as React from "react";

const easeOutExpo = (p: number) => (p >= 1 ? 1 : 1 - 2 ** (-10 * p));

/** Value shown at `progress` (0 to 1) of a count-up; the target itself under reduced motion. Keeps cents for fractional targets. */
export function countUpValue(target: number, progress: number, reduced: boolean): number {
  if (reduced || progress >= 1) return target;
  const decimals = Number.isInteger(target) ? 0 : 2;
  return Number((target * easeOutExpo(Math.max(0, progress))).toFixed(decimals));
}

export function prefersReducedMotion(): boolean {
  return typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/**
 * Counts a number up once, the first time it appears (a dashboard figure worth a short moment of
 * attention), then follows later values directly. Skipped entirely under reduced motion.
 */
export function useCountUp(target: number, durationMs = 600): number {
  const [value, setValue] = React.useState(() => (prefersReducedMotion() ? target : 0));
  const played = React.useRef(false);
  React.useEffect(() => {
    if (played.current || prefersReducedMotion() || durationMs <= 0) {
      played.current = true;
      setValue(target);
      return;
    }
    let frame = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const progress = Math.min(1, (now - start) / durationMs);
      setValue(countUpValue(target, progress, false));
      if (progress < 1) frame = requestAnimationFrame(tick);
      else played.current = true;
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [target, durationMs]);
  return value;
}
