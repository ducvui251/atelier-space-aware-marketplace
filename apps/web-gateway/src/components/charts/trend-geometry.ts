/** Pure helpers behind TrendChart: axis scale, tick thinning and which marks get emphasis or a number. */

/** Rounds a maximum up to a clean axis ceiling: 1, 2, 2.5, 5 or 10 times a power of ten. */
export function niceCeil(max: number): number {
  if (!(max > 0)) return 1;
  const power = 10 ** Math.floor(Math.log10(max));
  const f = max / power;
  const step = f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10;
  return step * power;
}

/** Baseline, middle and ceiling of the y axis. */
export function yTicks(max: number): number[] {
  const ceiling = niceCeil(max);
  return [0, ceiling / 2, ceiling];
}

export function axisLabel(value: number, currency: string): string {
  return new Intl.NumberFormat("en-US", { style: "currency", currency, notation: "compact", minimumFractionDigits: 0, maximumFractionDigits: 1 }).format(value);
}

/** Which x positions get a date label: first and last always, the rest evenly thinned. */
export function tickIndexes(count: number, maxTicks = 8): number[] {
  if (count <= 0) return [];
  if (count <= maxTicks) return Array.from({ length: count }, (_, i) => i);
  const slots = Math.max(2, maxTicks);
  const indexes = new Set<number>([0, count - 1]);
  for (let k = 1; k < slots - 1; k += 1) indexes.add(Math.round((k * (count - 1)) / (slots - 1)));
  return [...indexes].sort((a, b) => a - b);
}

export function peakIndex(values: number[]): number {
  return values.reduce((best, value, i) => (value > values[best] ? i : best), 0);
}

export type Emphasis = "active" | "dim" | "peak" | "normal";

/** The hovered bar is full strength and the rest dim; at rest only the peak stands out. */
export function emphasis(index: number, active: number | null, peak: number): Emphasis {
  if (active !== null) return index === active ? "active" : "dim";
  return index === peak ? "peak" : "normal";
}

/** Bars that carry a number: the peak, and the latest bar unless it would crowd the peak. Zero bars never do. */
export function labelIndexes(values: number[]): number[] {
  if (values.length === 0) return [];
  const peak = peakIndex(values);
  const latest = values.length - 1;
  const labels: number[] = [];
  if (values[peak] > 0) labels.push(peak);
  if (latest !== peak && values[latest] > 0 && Math.abs(latest - peak) >= 3) labels.push(latest);
  return labels.sort((a, b) => a - b);
}

/** Gap and minimum bar width for `count` bars in a plot `width` px wide, so they always fit (down to 1px bars). */
export function columnMetrics(count: number, width: number): { gap: number; minWidth: number } {
  const gap = count >= 60 ? 0 : count > 40 ? 1 : 4;
  const room = count > 0 ? (width - gap * (count - 1)) / count : 3;
  return { gap, minWidth: Math.max(1, Math.min(3, room)) };
}

/** Keyboard navigation over bars: the index to inspect next, null to clear, undefined when the key is not ours. */
export function nextIndex(key: string, current: number | null, count: number): number | null | undefined {
  if (count <= 0) return undefined;
  if (key === "ArrowRight") return current === null ? 0 : Math.min(count - 1, current + 1);
  if (key === "ArrowLeft") return current === null ? count - 1 : Math.max(0, current - 1);
  if (key === "Home") return 0;
  if (key === "End") return count - 1;
  if (key === "Escape") return null;
  return undefined;
}
