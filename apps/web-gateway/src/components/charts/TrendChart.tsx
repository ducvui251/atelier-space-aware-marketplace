"use client";

import * as React from "react";
import { cn, formatPrice } from "@/lib/utils";
import { axisLabel, columnMetrics, emphasis, labelIndexes, nextIndex, niceCeil, peakIndex, tickIndexes, yTicks, type Emphasis } from "./trend-geometry";
import { prefersReducedMotion } from "./use-count-up";

interface TrendChartProps {
  series: { period: string; amount: number }[];
  currency: string;
  from: string;
  to: string;
  /** What the bars measure, e.g. "Revenue (paid)". */
  label: string;
  /** Size of each bucket. */
  period?: "day" | "week" | "month";
}

const EASE = "cubic-bezier(0.23, 1, 0.32, 1)";
const OPACITY: Record<Emphasis, number> = { normal: 0.6, peak: 1, active: 1, dim: 0.28 };
const GROW_MS = 380;
const STAGGER_MS = 12;
const STAGGER_CAP_MS = 200;
const PLOT_HEIGHT = "h-52";

/** Buckets are UTC days, so labels are written in UTC too: the same date everywhere. */
function dateLabel(isoDate: string, period: "day" | "week" | "month"): string {
  const date = new Date(`${isoDate.slice(0, 10)}T00:00:00Z`);
  return date.toLocaleDateString("en-US", period === "month" ? { month: "short", timeZone: "UTC" } : { month: "short", day: "numeric", timeZone: "UTC" });
}

export function TrendChart({ series, currency, from, to, label, period = "day" }: TrendChartProps) {
  const [active, setActive] = React.useState<number | null>(null);
  const [tipLeft, setTipLeft] = React.useState(0);
  const [view, setView] = React.useState<"chart" | "table">("chart");
  const [grown, setGrown] = React.useState(false);
  const [landed, setLanded] = React.useState(false);
  const [width, setWidth] = React.useState(640);
  const plotRef = React.useRef<HTMLDivElement>(null);
  const columnsRef = React.useRef<HTMLDivElement>(null);
  const count = series.length;

  // Bars grow from the baseline when the chart appears or its number of buckets changes; a refresh with
  // the same buckets just moves the existing bars to their new heights (transitions retarget smoothly).
  React.useEffect(() => {
    setGrown(false);
    const frame = requestAnimationFrame(() => setGrown(true));
    return () => cancelAnimationFrame(frame);
  }, [count]);

  // Number labels fade in only once the bars have settled, after the first draw and after any new data.
  const signature = series.map((point) => point.amount).join(",");
  React.useEffect(() => {
    setLanded(false);
    const timer = setTimeout(() => setLanded(true), prefersReducedMotion() ? 0 : GROW_MS + Math.min(count * STAGGER_MS, STAGGER_CAP_MS) + 120);
    return () => clearTimeout(timer);
  }, [signature, count]);

  React.useEffect(() => {
    const node = plotRef.current;
    if (!node || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    observer.observe(node);
    return () => observer.disconnect();
  }, [view, count]);

  function inspect(index: number | null) {
    setActive(index);
    const column = index === null ? null : (columnsRef.current?.children[index] as HTMLElement | undefined);
    if (column) setTipLeft(column.offsetLeft + column.offsetWidth / 2);
  }

  const fromLabel = dateLabel(from, "day");
  const toLabel = dateLabel(to, "day");
  if (count === 0 || series.every((point) => point.amount === 0)) {
    return (
      <div className="rounded-lg border border-dashed border-border-strong bg-surface px-4 py-8 text-center text-body-sm text-muted-foreground">
        No revenue recorded between {fromLabel} and {toLabel} (UTC).
      </div>
    );
  }

  const values = series.map((point) => point.amount);
  const total = values.reduce((sum, value) => sum + value, 0);
  const ceiling = niceCeil(Math.max(...values));
  const peak = peakIndex(values);
  const labelled = new Set(labelIndexes(values));
  const ticks = new Set(tickIndexes(count, Math.max(2, Math.min(8, Math.floor(width / 72)))));
  const { gap, minWidth } = columnMetrics(count, width);
  const reduced = prefersReducedMotion();
  const summary = `${label} from ${fromLabel} to ${toLabel} (UTC): total ${formatPrice(total, currency)} across ${count} ${period}${count === 1 ? "" : "s"}.`;
  const activePoint = active !== null ? series[active] : null;
  const tooltipLeft = Math.min(Math.max(tipLeft, 64), Math.max(64, width - 64));

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-caption font-medium text-foreground">
          {label} per {period} <span className="font-normal text-muted-foreground">({currency}, UTC)</span>
        </p>
        <button
          type="button"
          aria-pressed={view === "table"}
          onClick={() => setView(view === "chart" ? "table" : "chart")}
          className="focus-ring -my-2 min-h-11 rounded-md px-3 text-caption text-muted-foreground transition-[color,transform] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] hover:text-foreground active:scale-[0.97]"
        >
          {view === "chart" ? "View as table" : "View as chart"}
        </button>
      </div>

      {view === "chart" ? (
        <div
          role="group"
          tabIndex={0}
          aria-label={`${summary} Use the left and right arrow keys to inspect each bar.`}
          onKeyDown={(event) => {
            const next = nextIndex(event.key, active, count);
            if (next === undefined) return;
            event.preventDefault();
            inspect(next);
          }}
          onBlur={() => setActive(null)}
          className="focus-ring flex rounded-md"
        >
          <div className={cn("relative w-12 shrink-0", PLOT_HEIGHT)} aria-hidden>
            {yTicks(ceiling).map((tick) => (
              <span key={tick} className="absolute right-2 translate-y-1/2 text-caption tabular-nums text-muted-foreground" style={{ bottom: `${(tick / ceiling) * 100}%` }}>
                {axisLabel(tick, currency)}
              </span>
            ))}
          </div>
          <div className="min-w-0 flex-1" ref={plotRef}>
            <div className={cn("relative", PLOT_HEIGHT)}>
              {yTicks(ceiling).map((tick) => (
                <div key={tick} aria-hidden className="absolute inset-x-0 border-t border-border" style={{ bottom: `${(tick / ceiling) * 100}%` }} />
              ))}
              <div ref={columnsRef} className="absolute inset-0 flex items-end justify-center" style={{ gap }}>
                {series.map((point, i) => {
                  const heightPct = (point.amount / ceiling) * 100;
                  const state = emphasis(i, active, peak);
                  const delay = reduced ? 0 : Math.min(i * STAGGER_MS, STAGGER_CAP_MS);
                  return (
                    <div
                      key={point.period}
                      aria-hidden
                      onMouseEnter={(event) => { setActive(i); setTipLeft(event.currentTarget.offsetLeft + event.currentTarget.offsetWidth / 2); }}
                      onMouseLeave={() => setActive(null)}
                      className="relative flex h-full items-end rounded-sm"
                      style={{ flex: "1 1 0", minWidth, maxWidth: 28 }}
                    >
                      <div className="absolute inset-y-0 -inset-x-px rounded-sm bg-muted transition-opacity duration-100 ease-out" style={{ opacity: active === i ? 1 : 0 }} aria-hidden />
                      {/* The bar is always full height and only revealed from the baseline up (clip-path is paint-only, so
                          growing and morphing never trigger layout, and the rounded top stays crisp). */}
                      <div
                        className="chart-bar relative h-full w-full"
                        style={{
                          clipPath: grown && point.amount > 0 ? `inset(calc(100% - max(2px, ${heightPct}%)) 0 0 0 round 3px 3px 0 0)` : "inset(100% 0 0 0)",
                          opacity: OPACITY[state],
                          transition: `clip-path ${GROW_MS}ms ${EASE} ${delay}ms, opacity 120ms ease-out`,
                        }}
                      />
                      {labelled.has(i) ? (
                        <div aria-hidden className="pointer-events-none absolute inset-x-0 bottom-0" style={{ height: `max(2px, ${heightPct}%)` }}>
                          <span
                            className="absolute bottom-full left-1/2 mb-1 -translate-x-1/2 whitespace-nowrap text-caption font-medium tabular-nums text-foreground"
                            style={{ opacity: landed && active === null ? 1 : 0, transition: "opacity 120ms ease-out" }}
                          >
                            {formatPrice(point.amount, currency)}
                          </span>
                        </div>
                      ) : null}
                    </div>
                  );
                })}
              </div>
              {activePoint ? (
                <div
                  aria-hidden
                  className="chart-float pointer-events-none absolute top-1 z-10 -translate-x-1/2 rounded-md border border-border bg-surface px-2.5 py-1.5 text-caption shadow-md"
                  style={{ left: tooltipLeft }}
                >
                  <p className="text-muted-foreground">{period === "week" ? "Week of " : ""}{dateLabel(activePoint.period, period)}</p>
                  <p className="font-medium tabular-nums text-foreground">{formatPrice(activePoint.amount, currency)}</p>
                </div>
              ) : null}
            </div>
            <div className="flex justify-center" style={{ gap }} aria-hidden>
              {series.map((point, i) => (
                <div key={point.period} className="relative h-6" style={{ flex: "1 1 0", minWidth, maxWidth: 28 }}>
                  {ticks.has(i) ? (
                    <span className="absolute left-1/2 top-1.5 -translate-x-1/2 whitespace-nowrap text-caption tabular-nums text-muted-foreground">{dateLabel(point.period, period)}</span>
                  ) : null}
                </div>
              ))}
            </div>
          </div>
        </div>
      ) : (
        <div className="max-h-64 overflow-y-auto rounded-lg border border-border">
          <table className="w-full text-body-sm">
            <caption className="sr-only">{summary}</caption>
            <thead className="chart-float sticky top-0 bg-muted text-caption text-muted-foreground">
              <tr>
                <th scope="col" className="px-4 py-2 text-left font-medium">Date (UTC)</th>
                <th scope="col" className="px-4 py-2 text-right font-medium">{label}</th>
              </tr>
            </thead>
            <tbody>
              {series.map((point) => (
                <tr key={point.period} className="border-t border-border">
                  <td className="px-4 py-2 text-foreground">{point.period.slice(0, 10)}</td>
                  <td className="px-4 py-2 text-right tabular-nums text-foreground">{formatPrice(point.amount, currency)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <p className="text-caption text-muted-foreground">{summary}</p>
      <p className="sr-only" role="status" aria-live="polite">{activePoint ? `${dateLabel(activePoint.period, period)}: ${formatPrice(activePoint.amount, currency)}` : ""}</p>
    </div>
  );
}
