type Point = [number, number];
export interface CeilingRun { start: Point; end: Point; }

/** Clip horizontal/vertical ceiling runs to a simple closed room polygon. */
export function ceilingRuns(points: readonly Point[], axis: 0 | 1, fraction: number): CeilingRun[] {
  if (points.length < 3) return [];
  const crossAxis = axis === 0 ? 1 : 0;
  const coordinates = points.map((point) => point[crossAxis]);
  const min = Math.min(...coordinates);
  const max = Math.max(...coordinates);
  const cross = min + (max - min) * fraction;
  const intersections: number[] = [];
  points.forEach((a, index) => {
    const b = points[(index + 1) % points.length];
    if ((a[crossAxis] <= cross && b[crossAxis] > cross) || (b[crossAxis] <= cross && a[crossAxis] > cross)) {
      intersections.push(a[axis] + (cross - a[crossAxis]) / (b[crossAxis] - a[crossAxis]) * (b[axis] - a[axis]));
    }
  });
  intersections.sort((a, b) => a - b);
  const runs: CeilingRun[] = [];
  for (let i = 0; i + 1 < intersections.length; i += 2) {
    const start = intersections[i] + 0.1;
    const end = intersections[i + 1] - 0.1;
    if (end - start < 0.25) continue;
    runs.push(axis === 0 ? { start: [start, cross], end: [end, cross] } : { start: [cross, start], end: [cross, end] });
  }
  return runs;
}
