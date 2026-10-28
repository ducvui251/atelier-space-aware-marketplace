import type { TrendPoint } from "@atelier/contracts";

export type Delta = { kind: "pct"; value: number } | { kind: "new" } | { kind: "none" };
export interface DeltaView { text: string; arrow: "up" | "down" | "flat"; good: boolean | null }

/** Change against the previous period. A first sale after nothing is "new"; nothing in either period is "none". */
export function percentDelta(now: number, prev: number): Delta {
  if (prev === 0) return now > 0 ? { kind: "new" } : { kind: "none" };
  return { kind: "pct", value: ((now - prev) / prev) * 100 };
}

export function windowTotals(points: { amount: number; orders: number }[]): { amount: number; orders: number } {
  return points.reduce((total, point) => ({ amount: total.amount + point.amount, orders: total.orders + point.orders }), { amount: 0, orders: 0 });
}

export function averageOrderValue(amount: number, orders: number): number | null {
  return orders > 0 ? amount / orders : null;
}

/** Cancelled over cancelled plus paid (orders still inside their checkout window have no outcome yet and are not counted). */
export function cancellationRate(outcome: { paid: number; cancelled: number }): number | null {
  const total = outcome.paid + outcome.cancelled;
  return total > 0 ? outcome.cancelled / total : null;
}

/** Difference of two 0..1 rates in percentage points, as a pct-kind delta whose value is in points. */
export function rateDeltaPoints(current: number | null, previous: number | null): Delta {
  if (current === null || previous === null) return { kind: "none" }; // no comparison is possible without both periods
  return { kind: "pct", value: (current - previous) * 100 };
}

export function deltaView(delta: Delta, options: { higherIsBetter: boolean; unit?: "%" | "pts" }): DeltaView {
  if (delta.kind === "none") return { text: "—", arrow: "flat", good: null };
  if (delta.kind === "new") return { text: "new", arrow: "up", good: options.higherIsBetter };
  const size = Number(Math.abs(delta.value).toFixed(1));
  const text = options.unit === "pts" ? `${size} pts` : `${size}%`;
  if (size === 0) return { text, arrow: "flat", good: null };
  const up = delta.value > 0;
  return { text, arrow: up ? "up" : "down", good: up === options.higherIsBetter };
}

/** How long something has waited, in the largest whole unit; null when the date is missing or unreadable. */
export function waitingLabel(oldestAt: string | null | undefined, now: Date): string | null {
  if (!oldestAt) return null;
  const since = Date.parse(oldestAt);
  if (Number.isNaN(since)) return null;
  const minutes = Math.floor(Math.max(0, now.getTime() - since) / 60_000);
  const unit = (count: number, name: string) => `${count} ${name}${count === 1 ? "" : "s"}`;
  if (minutes < 1) return "under a minute";
  if (minutes < 60) return unit(minutes, "minute");
  if (minutes < 60 * 24) return unit(Math.floor(minutes / 60), "hour");
  return unit(Math.floor(minutes / (60 * 24)), "day");
}

/** The last `days` days against the `days` before them, across the boundary between the two series. */
export function sliceTrend(trend: { series: TrendPoint[]; previousSeries: TrendPoint[] }, days: 7 | 30): { current: TrendPoint[]; previous: TrendPoint[] } {
  const all = [...trend.previousSeries, ...trend.series];
  return { current: all.slice(-days), previous: all.slice(-2 * days, -days) };
}

export function compactMoney(amount: number): string {
  const trim = (n: number) => n.toFixed(1).replace(/\.0$/, "");
  if (amount >= 1_000_000) return `$${trim(amount / 1_000_000)}m`;
  if (amount >= 1_000) return `$${trim(amount / 1_000)}k`;
  return `$${Math.round(amount)}`;
}

/** SVG polyline points for a sparkline; a flat series is a line through the middle, fewer than two values draw nothing. */
export function sparklinePoints(values: number[], width: number, height: number, pad = 3): string {
  if (values.length < 2) return "";
  const min = Math.min(...values);
  const max = Math.max(...values);
  const step = width / (values.length - 1);
  return values
    .map((value, i) => {
      const y = max === min ? height / 2 : pad + (1 - (value - min) / (max - min)) * (height - 2 * pad);
      return `${(i * step).toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");
}
