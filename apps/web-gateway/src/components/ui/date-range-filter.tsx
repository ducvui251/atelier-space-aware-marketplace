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
const dateInput = "focus-ring h-11 rounded-full border border-border bg-surface px-5 text-body text-foreground";

function DateField({ label, ...input }: { label: string } & React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <label data-reveal-stagger="" className="flex flex-col gap-1.5">
      <span className="eyebrow">{label}</span>
      <input type="date" {...input} className={dateInput} />
    </label>
  );
}

/** Same look as the catalog filters: eyebrow-labelled rounded controls. Presets in a dropdown; "Custom range" adds From and To. */
export function DateRangeFilter({ preset, setPreset, custom, setCustom }: ReturnType<typeof useDateRange>) {
  return (
    <div className="flex flex-wrap items-end gap-3">
      <FilterSelect label="Date range" eyebrow value={preset} options={DATE_PRESETS} onChange={setPreset} />
      {preset === "custom" ? (
        <>
          <DateField label="From" value={custom.from} max={custom.to || undefined} onChange={(e) => setCustom({ ...custom, from: e.target.value })} />
          <DateField label="To" value={custom.to} min={custom.from || undefined} onChange={(e) => setCustom({ ...custom, to: e.target.value })} />
        </>
      ) : null}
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
