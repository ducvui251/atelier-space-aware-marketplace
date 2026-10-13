"use client";

import * as React from "react";
import { FilterSelect } from "@/components/ui/filter-select";

export type DatePreset = "all" | "7" | "30" | "90" | "year" | "custom";

const DATE_PRESETS: { value: DatePreset; label: string }[] = [
  { value: "all", label: "All time" },
  { value: "7", label: "Last 7 days" },
  { value: "30", label: "Last 30 days" },
  { value: "90", label: "Last 90 days" },
  { value: "year", label: "This year" },
  { value: "custom", label: "Custom range…" },
];

/** Local calendar day as YYYY-MM-DD (en-CA), so days compare as plain strings. */
export const localDay = (d: Date) => d.toLocaleDateString("en-CA");

function presetRange(p: Exclude<DatePreset, "custom">) {
  const now = new Date();
  if (p === "all") return { from: "", to: "" };
  if (p === "year") return { from: localDay(new Date(now.getFullYear(), 0, 1)), to: localDay(now) };
  return { from: localDay(new Date(now.getFullYear(), now.getMonth(), now.getDate() - (Number(p) - 1))), to: localDay(now) };
}

/** State for a date-range filter: `from`/`to` are inclusive local days (YYYY-MM-DD, "" = open). */
export function useDateRange() {
  const [preset, setPreset] = React.useState<DatePreset>("all");
  const [custom, setCustom] = React.useState({ from: "", to: "" });
  const { from, to } = preset === "custom" ? custom : presetRange(preset);
  return { preset, setPreset, custom, setCustom, from, to };
}

/** The range as instants for a server query: local midnight of `from` up to (excluding) local midnight after `to`. */
export function dayRangeInstants({ from, to }: { from: string; to: string }) {
  const nextDay = (day: string) => {
    const d = new Date(`${day}T00:00`);
    d.setDate(d.getDate() + 1);
    return d;
  };
  return { from: from ? new Date(`${from}T00:00`).toISOString() : undefined, to: to ? nextDay(to).toISOString() : undefined };
}

const shortDay = (day: string) => new Date(`${day}T00:00`).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
const dateInput = "focus-ring h-10 rounded-full border border-border bg-surface px-4 text-body-sm text-foreground";

/** Etsy-style range picker: a rounded preset dropdown, plus two day inputs for "Custom range". */
export function DateRangeFilter({ preset, setPreset, custom, setCustom }: ReturnType<typeof useDateRange>) {
  return (
    <div className="flex flex-wrap items-center justify-end gap-2">
      {preset === "custom" ? (
        <>
          <input type="date" aria-label="From date" value={custom.from} max={custom.to || undefined} onChange={(e) => setCustom({ ...custom, from: e.target.value })} className={dateInput} />
          <span className="text-body-sm text-muted-foreground">to</span>
          <input type="date" aria-label="To date" value={custom.to} min={custom.from || undefined} onChange={(e) => setCustom({ ...custom, to: e.target.value })} className={dateInput} />
        </>
      ) : null}
      <FilterSelect compact ariaLabel="Date range" value={preset} options={DATE_PRESETS} onChange={setPreset} />
    </div>
  );
}

/** "9 orders · Sep 16, 2026" under the filter while a closed range is set. */
export function DateRangeNote({ from, to, count, noun = "order" }: { from: string; to: string; count: number; noun?: string }) {
  if (!from || !to) return null;
  return (
    <p className="mt-3 text-body-sm text-muted-foreground">
      {count} {noun}{count === 1 ? "" : "s"} · {from === to ? shortDay(from) : `${shortDay(from)} – ${shortDay(to)}`}
    </p>
  );
}
