"use client";

import * as React from "react";
import type { AdminStats, TrendPoint } from "@atelier/contracts";
import { cn, formatPrice } from "@/lib/utils";
import { deltaView, percentDelta, sliceTrend, windowTotals } from "@/lib/admin-dashboard";
import { axisLabel, nextIndex, niceCeil, tickIndexes, yTicks } from "@/components/charts/trend-geometry";

const W = 640;
const H = 200;
const PAD = { left: 48, right: 12, top: 14, bottom: 26 };

/** Buckets are UTC days, so labels are written in UTC too: the same date everywhere. */
function dateLabel(isoDate: string): string {
  return new Date(`${isoDate.slice(0, 10)}T00:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
}

function describeChange(current: number, previous: number, days: number): string {
  const delta = percentDelta(current, previous);
  if (delta.kind === "new") return `no sales in the previous ${days} days`;
  if (delta.kind === "none") return `no change from the previous ${days} days`;
  const { text, arrow } = deltaView(delta, { higherIsBetter: true });
  return arrow === "flat" ? `unchanged from the previous ${days} days` : `${arrow} ${text} compared with the previous ${days} days`;
}

/** Hook-free chart so it can be rendered for tests: this period as an area line, the previous period dashed. */
export function RevenueCompareView({ current, previous, currency, active }: { current: TrendPoint[]; previous: TrendPoint[]; currency: string; active: number | null }) {
  const days = current.length;
  const total = windowTotals(current).amount;
  const previousTotal = windowTotals(previous).amount;
  if (total === 0 && previousTotal === 0) {
    return (
      <div className="rounded-lg border border-dashed border-border-strong px-4 py-8 text-center text-body-sm text-muted-foreground">
        No revenue recorded in the last {days} days (UTC).
      </div>
    );
  }

  const ceiling = niceCeil(Math.max(...current.map((p) => p.amount), ...previous.map((p) => p.amount)));
  const plotW = W - PAD.left - PAD.right;
  const plotH = H - PAD.top - PAD.bottom;
  const x = (i: number) => PAD.left + (days <= 1 ? 0.5 : i / (days - 1)) * plotW;
  const y = (value: number) => PAD.top + (1 - value / ceiling) * plotH;
  const line = (points: TrendPoint[]) => points.map((p, i) => `${x(i).toFixed(1)},${y(p.amount).toFixed(1)}`).join(" ");
  const base = y(0).toFixed(1);
  const summary = `Revenue per day for the last ${days} days: ${formatPrice(total, currency)}, ${describeChange(total, previousTotal, days)}.`;
  const point = active !== null ? current[active] : undefined;
  const before = active !== null ? previous[active] : undefined;
  const tipLeft = point ? Math.min(Math.max((x(active!) / W) * 100, 14), 86) : 0;

  return (
    <div className="relative">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={summary} className="h-auto w-full">
        {yTicks(ceiling).map((tick) => (
          <g key={tick}>
            <line x1={PAD.left} x2={W - PAD.right} y1={y(tick)} y2={y(tick)} className={tick === 0 ? "stroke-border-strong" : "stroke-border"} />
            <text x={PAD.left - 8} y={y(tick) + 4} textAnchor="end" className="fill-muted-foreground text-[11px]">{axisLabel(tick, currency)}</text>
          </g>
        ))}
        {tickIndexes(days, Math.min(6, days)).map((i) => (
          <text key={i} x={x(i)} y={H - 6} textAnchor={i === days - 1 && days > 1 ? "end" : "middle"} className="fill-muted-foreground text-[11px]">{dateLabel(current[i].period)}</text>
        ))}
        <polyline points={line(previous)} fill="none" strokeWidth="1.5" strokeDasharray="4 4" className="stroke-muted-foreground" />
        <polygon points={`${x(0)},${base} ${line(current)} ${x(days - 1)},${base}`} className="fill-primary/10" />
        <polyline points={line(current)} fill="none" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="stroke-primary" />
        {point ? (
          <>
            <line x1={x(active!)} x2={x(active!)} y1={PAD.top} y2={H - PAD.bottom} className="stroke-border-strong" />
            <circle cx={x(active!)} cy={y(point.amount)} r="4" strokeWidth="2" className="fill-primary stroke-surface" />
          </>
        ) : (
          <circle cx={x(days - 1)} cy={y(current[days - 1].amount)} r="4" strokeWidth="2" className="fill-primary stroke-surface" />
        )}
      </svg>
      {point ? (
        <div aria-hidden className="chart-float pointer-events-none absolute top-0 z-10 -translate-x-1/2 rounded-md border border-border bg-surface px-2.5 py-1.5 text-caption shadow-md" style={{ left: `${tipLeft}%` }}>
          <p className="text-muted-foreground">{dateLabel(point.period)}</p>
          <p className="font-medium tabular-nums text-foreground">{formatPrice(point.amount, currency)}</p>
          {before ? <p className="tabular-nums text-muted-foreground">{`Before: ${formatPrice(before.amount, currency)}`}</p> : null}
        </div>
      ) : null}
      <p role="status" aria-live="polite" className="sr-only">
        {point ? `${dateLabel(point.period)}: ${formatPrice(point.amount, currency)}${before ? `, before ${formatPrice(before.amount, currency)}` : ""}` : ""}
      </p>
      {/* A table ignores overflow:hidden, so the screen-reader-only clipping has to sit on a div around it or the hidden rows still make the page scroll. */}
      <div className="sr-only">
        <table>
          <caption>{summary}</caption>
          <thead>
            <tr>
              <th scope="col">Date (UTC)</th>
              <th scope="col">Revenue</th>
            </tr>
          </thead>
          <tbody>
            {current.map((p) => (
              <tr key={p.period}>
                <td>{p.period.slice(0, 10)}</td>
                <td>{formatPrice(p.amount, currency)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

const RANGES = [30, 7] as const;

/** Revenue trend card: 30 or 7 days against the period before, inspectable with the mouse or the arrow keys. */
export function RevenueCompare({ trend, index = 0 }: { trend: NonNullable<AdminStats["revenueTrend"]>; index?: number }) {
  const [range, setRange] = React.useState<7 | 30>(30);
  const [active, setActive] = React.useState<number | null>(null);
  const { current, previous } = sliceTrend(trend, range);

  function pick(days: 7 | 30) {
    setRange(days);
    setActive(null);
  }

  return (
    <div style={{ "--i": index } as React.CSSProperties} className="rise-in rounded-lg border border-border bg-surface p-5">
      <div className="flex items-center justify-between gap-3">
        <p className="text-caption font-medium text-foreground">Revenue trend <span className="font-normal text-muted-foreground">({trend.currency}, UTC)</span></p>
        <div className="flex gap-1">
          {RANGES.map((days) => (
            <button
              key={days}
              type="button"
              aria-pressed={range === days}
              onClick={() => pick(days)}
              className={cn("focus-ring min-h-11 min-w-11 rounded-md px-3 text-caption transition-colors", range === days ? "bg-muted text-foreground" : "text-muted-foreground hover:text-foreground")}
            >
              {`${days}d`}
            </button>
          ))}
        </div>
      </div>
      <div
        role="group"
        tabIndex={0}
        aria-label="Revenue trend. Use the left and right arrow keys to inspect each day."
        className="focus-ring mt-2 rounded-md"
        onKeyDown={(event) => {
          const next = nextIndex(event.key, active, current.length);
          if (next === undefined) return;
          event.preventDefault();
          setActive(next);
        }}
        onMouseMove={(event) => {
          const box = event.currentTarget.getBoundingClientRect();
          const plotX = ((event.clientX - box.left) / box.width) * W - PAD.left;
          const ratio = Math.min(1, Math.max(0, plotX / (W - PAD.left - PAD.right)));
          setActive(Math.round(ratio * (current.length - 1)));
        }}
        onMouseLeave={() => setActive(null)}
        onBlur={() => setActive(null)}
      >
        <RevenueCompareView current={current} previous={previous} currency={trend.currency} active={active} />
      </div>
      <div className="mt-2 flex gap-4 text-caption text-muted-foreground">
        <span className="inline-flex items-center gap-1.5"><span aria-hidden className="h-0.5 w-4 bg-foreground" />This period</span>
        <span className="inline-flex items-center gap-1.5"><span aria-hidden className="h-0 w-4 border-t border-dashed border-muted-foreground" />Previous period</span>
      </div>
    </div>
  );
}
