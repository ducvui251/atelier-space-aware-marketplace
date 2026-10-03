"use client";

import * as React from "react";
import { formatPrice } from "@/lib/utils";

interface RevenueTrendChartProps {
  series: { period: string; amount: number }[];
  currency: string;
  from: string;
  to: string;
  /** What the bars measure, e.g. "Revenue received". */
  label?: string;
  /** Bucket size of each bar, spelled out on the axis. */
  period?: "day" | "week" | "month";
}

/**
 * Plain SVG/CSS bar chart (§4.6 of the defect audit) — no charting
 * dependency added for one series. The <svg> carries an aria-label with
 * the same summary a sighted user gets from the bars, and a visually
 * hidden table repeats every data point, so the chart doesn't depend on
 * color or vision to be understood.
 *
 * This is a magnitude series (one measure over time), so per the dataviz
 * skill's form heuristic it gets ONE hue ramped by value (sequential), not
 * a rainbow — bars fade from a light tint at low values to full --primary
 * at the peak. The peak and most-recent bar get a direct value label
 * (selective, not one on every bar) so the headline numbers don't require
 * hovering to read.
 *
 * Every bar also carries its own hover/focus tooltip (interaction.md):
 * the mark itself is the hit target, sized past the visible bar so short
 * bars are still easy to land on, and the hovered/focused bar lifts to
 * full opacity so the reader sees it respond.
 */
export function RevenueTrendChart({ series, currency, from, to, label = "Revenue", period = "day" }: RevenueTrendChartProps) {
  const [activeIndex, setActiveIndex] = React.useState<number | null>(null);
  // Bars grow up from the baseline on mount/data-change instead of
  // appearing fully drawn — a still chart reads as a static image, a
  // brief grow-in reads as live data.
  const [mounted, setMounted] = React.useState(false);
  React.useEffect(() => {
    setMounted(false);
    const frame = requestAnimationFrame(() => setMounted(true));
    return () => cancelAnimationFrame(frame);
  }, [series]);
  const fromLabel = new Date(from).toLocaleDateString("en-US", { month: "short", day: "numeric" });
  const toLabel = new Date(to).toLocaleDateString("en-US", { month: "short", day: "numeric" });

  if (series.length === 0 || series.every((point) => point.amount === 0)) {
    return (
      <div className="rounded-lg border border-dashed border-border-strong bg-surface px-4 py-8 text-center text-body-sm text-muted-foreground">
        No revenue recorded between {fromLabel} and {toLabel}.
      </div>
    );
  }

  const total = series.reduce((sum, point) => sum + point.amount, 0);
  const max = Math.max(...series.map((point) => point.amount), 1);
  const peakIndex = series.reduce((best, point, i) => (point.amount > series[best].amount ? i : best), 0);
  const latestIndex = series.length - 1;
  const width = 600;
  const labelSpace = 22; // headroom above bars for direct value labels
  const axisSpace = 18; // headroom below bars for the date axis
  const barsHeight = 158;
  const height = labelSpace + barsHeight + axisSpace;
  const baselineY = labelSpace + barsHeight;
  const gap = 4;
  const barWidth = (width - gap * (series.length - 1)) / series.length;
  const summary = `Revenue trend from ${fromLabel} to ${toLabel}: total ${formatPrice(total, currency)} across ${series.length} day${series.length === 1 ? "" : "s"}.`;

  function dayLabel(period: string) {
    return new Date(period).toLocaleDateString("en-US", { month: "short", day: "numeric" });
  }

  // Thin axis ticks so labels never collide: past ~8 bars, only every Nth
  // date is drawn (always keeping the first and last), same as a
  // y-axis rounding to clean values rather than labeling every point.
  const maxTicks = 8;
  const tickStride = Math.max(1, Math.ceil(series.length / maxTicks));
  const isTick = (i: number) => i === 0 || i === latestIndex || i % tickStride === 0;

  const active = activeIndex !== null ? series[activeIndex] : null;
  const tooltipWidth = 96;
  const tooltipHeight = 34;
  const tooltipX = activeIndex !== null
    ? Math.min(Math.max(activeIndex * (barWidth + gap) + barWidth / 2 - tooltipWidth / 2, 0), width - tooltipWidth)
    : 0;

  return (
    <div className="flex flex-col gap-2">
      <p className="text-caption font-medium text-foreground">
        {label} per {period} <span className="font-normal text-muted-foreground">({currency}, bars show amount in each {period})</span>
      </p>
      <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label={summary} className="h-48 w-full overflow-visible">
        {/* Baseline — recessive, grounds the bars instead of letting them float. */}
        <line x1={0} y1={baselineY} x2={width} y2={baselineY} className="stroke-border" strokeWidth={1} />
        {series.map((point, i) => {
          const ratio = point.amount / max;
          const isActive = activeIndex === i;
          // Sequential ramp within one hue: light tint at low values, full
          // strength at the peak, never fully transparent so a $0 day still
          // registers as a mark rather than disappearing. The active bar
          // lifts to full strength so hover/focus reads as a response.
          const opacity = isActive ? 1 : point.amount > 0 ? 0.28 + 0.72 * ratio : 0.12;
          const barHeight = ratio * (barsHeight - 8);
          const x = i * (barWidth + gap);
          const drawnHeight = mounted ? Math.max(barHeight, point.amount > 0 ? 2 : 0) : 0;
          const y = baselineY - drawnHeight;
          // Sparse data (a handful of active days) gets every bar labeled —
          // nothing unwritten to mistake for a placeholder. Once there are
          // more points than the axis itself thins to, fall back to
          // labeling just the peak and the most recent bar.
          const isCallout = series.length <= maxTicks || i === peakIndex || i === latestIndex;
          return (
            <g key={point.period}>
              <rect
                x={x}
                y={y}
                width={barWidth}
                height={drawnHeight}
                rx={4}
                style={{
                  fill: "var(--primary)",
                  fillOpacity: opacity,
                  transition: `height 420ms var(--ease-out, ease-out) ${i * 12}ms, y 420ms var(--ease-out, ease-out) ${i * 12}ms, fill-opacity 120ms ease`,
                }}
              />
              {isCallout && point.amount > 0 ? (
                <text
                  x={x + barWidth / 2}
                  y={Math.max(y - 6, labelSpace - 12)}
                  textAnchor="middle"
                  className="fill-foreground font-display text-[11px] font-medium"
                >
                  {formatPrice(point.amount, currency)}
                </text>
              ) : null}
              {isTick(i) ? (
                <text
                  x={x + barWidth / 2}
                  y={baselineY + 13}
                  textAnchor="middle"
                  className="fill-muted-foreground text-[9px]"
                >
                  {dayLabel(point.period)}
                </text>
              ) : null}
              {/* Hit target — the full column height, not just the visible
                  bar, so a near-empty day is still easy to hover/focus
                  (interaction.md: the mark's hit area extends past its
                  painted pixels). Transparent; the rect above carries the
                  paint. */}
              <rect
                x={x}
                y={labelSpace}
                width={barWidth}
                height={barsHeight}
                fill="transparent"
                tabIndex={0}
                role="img"
                aria-label={`${dayLabel(point.period)}: ${formatPrice(point.amount, currency)}`}
                className="cursor-pointer outline-none"
                onPointerEnter={() => setActiveIndex(i)}
                onPointerLeave={() => setActiveIndex((current) => (current === i ? null : current))}
                onFocus={() => setActiveIndex(i)}
                onBlur={() => setActiveIndex((current) => (current === i ? null : current))}
              />
            </g>
          );
        })}
        {active ? (
          <foreignObject x={tooltipX} y={0} width={tooltipWidth} height={tooltipHeight} className="pointer-events-none overflow-visible">
            <div className="flex flex-col items-center gap-0.5 rounded-md border border-border bg-surface px-2 py-1 text-center shadow-md">
              <span className="font-display text-[11px] font-medium leading-none text-foreground">
                {formatPrice(active.amount, currency)}
              </span>
              <span className="text-[9px] leading-none text-muted-foreground">{dayLabel(active.period)}</span>
            </div>
          </foreignObject>
        ) : null}
      </svg>
      <p className="text-center text-caption text-muted-foreground">{period === "day" ? "Date" : `Start date of each ${period}`}</p>
      <div className="flex items-center justify-between text-caption text-muted-foreground">
        <span>{summary}</span>
        <span className="flex items-center gap-1.5 whitespace-nowrap">
          <span className="inline-block size-2 rounded-full" style={{ background: "var(--primary)" }} />
          Peak {dayLabel(series[peakIndex].period)}
        </span>
      </div>
      <table className="sr-only">
        <caption>Daily revenue, {fromLabel} to {toLabel}</caption>
        <thead>
          <tr>
            <th>Date</th>
            <th>Revenue</th>
          </tr>
        </thead>
        <tbody>
          {series.map((point) => (
            <tr key={point.period}>
              <td>{dayLabel(point.period)}</td>
              <td>{formatPrice(point.amount, currency)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
