"use client";

import * as React from "react";
import { Check, Minus, Plus, X } from "lucide-react";
import {
  AVAILABILITY_OPTIONS,
  EDITION_OPTIONS,
  ORIENTATION_OPTIONS,
  PRICE_BUCKETS,
  SIZE_OPTIONS,
  activeFilterChips,
  colorSwatch,
  listOf,
  priceRangeError,
  toggleListValue,
  type ArtworkFilterQuery,
  type FilterOption,
} from "@/lib/artwork-filters";
import { cn } from "@/lib/utils";

type QueryPatch = Partial<Record<keyof ArtworkFilterQuery, string | undefined>>;
type Field = "style" | "color" | "orientation" | "size" | "price" | "edition" | "availability";

/** Long lists open on the most common values; the rest sit behind "Show more". */
const VISIBLE_OPTIONS = 6;
/** Beyond this many values a list also gets its own search box. */
const SEARCH_FROM = 8;

const BOX = "size-[18px] shrink-0 cursor-pointer accent-primary";

/** One filter group as a native, keyboard-friendly disclosure: a bold title, a badge when something is chosen, and − or + at the end. */
function Group({ title, chosen, children }: { title: string; chosen: number; children: React.ReactNode }) {
  return (
    <details open className="group border-b border-border last:border-b-0">
      <summary className="focus-ring flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 rounded-sm py-1 text-body-sm font-medium text-foreground [&::-webkit-details-marker]:hidden">
        <span className="flex items-center gap-2">
          {title}
          {chosen > 0 ? <span className="inline-flex min-w-5 items-center justify-center rounded-full bg-primary px-1.5 text-caption tabular-nums text-primary-foreground">{chosen}</span> : null}
        </span>
        <Minus aria-hidden className="hidden size-4 text-muted-foreground group-open:block" />
        <Plus aria-hidden className="size-4 text-muted-foreground group-open:hidden" />
      </summary>
      <div className="pb-4 pt-1">{children}</div>
    </details>
  );
}

function TickBox({ value, label, count, checked, disabled, onToggle }: { value: string; label: string; count?: number; checked: boolean; disabled?: boolean; onToggle: (value: string) => void }) {
  return (
    <label className="flex min-h-11 cursor-pointer items-center gap-3 rounded-sm px-1 text-body-sm text-foreground transition-colors hover:bg-muted/60 has-[:disabled]:cursor-not-allowed has-[:disabled]:opacity-60">
      <input type="checkbox" value={value} checked={checked} disabled={disabled} onChange={() => onToggle(value)} className={BOX} />
      <span className="min-w-0 flex-1 truncate" title={label}>{label}</span>
      {count !== undefined ? <span className="text-caption tabular-nums text-muted-foreground">{count.toLocaleString("en-US")}</span> : null}
    </label>
  );
}

function TickList({ options, selected, disabled, onToggle }: { options: FilterOption[]; selected: string[]; disabled?: boolean; onToggle: (value: string) => void }) {
  return (
    <div className="flex flex-col">
      {options.map((option) => (
        <TickBox key={option.value} value={option.value} label={option.label} count={option.count} checked={selected.includes(option.value)} disabled={disabled} onToggle={onToggle} />
      ))}
    </div>
  );
}

/** A long list: the most common values, a search box once it is long, and Show more. A chosen value is never left hidden. */
function LongList({ options, selected, label, disabled, onToggle }: { options: FilterOption[]; selected: string[]; label: string; disabled?: boolean; onToggle: (value: string) => void }) {
  const hiddenChoice = options.slice(VISIBLE_OPTIONS).some((option) => selected.includes(option.value));
  const [expanded, setExpanded] = React.useState(hiddenChoice);
  const [search, setSearch] = React.useState("");
  const needle = search.trim().toLowerCase();
  const matching = needle ? options.filter((option) => option.label.toLowerCase().includes(needle)) : options;
  const shown = expanded || needle ? matching : matching.slice(0, VISIBLE_OPTIONS);
  return (
    <div className="flex flex-col gap-1">
      {options.length > SEARCH_FROM ? (
        <input
          type="search"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          aria-label={`Search ${label}`}
          placeholder={`Search ${label}`}
          className="mb-1 min-h-11 w-full rounded-full border border-border bg-surface px-4 text-body-sm text-foreground placeholder:text-muted-foreground"
        />
      ) : null}
      <TickList options={shown} selected={selected} disabled={disabled} onToggle={onToggle} />
      {needle && matching.length === 0 ? <p className="px-1 text-body-sm text-muted-foreground">Nothing matches that.</p> : null}
      {!needle && !expanded && options.length > VISIBLE_OPTIONS ? (
        <button type="button" onClick={() => setExpanded(true)} className="focus-ring min-h-11 w-fit rounded-sm px-1 text-body-sm text-foreground underline underline-offset-2">
          Show more ({options.length - VISIBLE_OPTIONS})
        </button>
      ) : null}
      {!needle && expanded && options.length > VISIBLE_OPTIONS ? (
        <button type="button" onClick={() => setExpanded(false)} className="focus-ring min-h-11 w-fit rounded-sm px-1 text-body-sm text-foreground underline underline-offset-2">
          Show less
        </button>
      ) : null}
    </div>
  );
}

/** Black or white, whichever reads on the swatch; the tick on a chosen colour must never vanish into it. */
function inkOn(hex: string): string {
  const [r, g, b] = [1, 3, 5].map((start) => parseInt(hex.slice(start, start + 2), 16) / 255);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.55 ? "#111111" : "#ffffff";
}

function Swatches({ options, selected, disabled, onToggle }: { options: FilterOption[]; selected: string[]; disabled?: boolean; onToggle: (value: string) => void }) {
  return (
    <ul className="flex flex-wrap gap-x-0.5">
      {options.map((option) => {
        const checked = selected.includes(option.value);
        const hex = colorSwatch(option.value);
        return (
          <li key={option.value}>
            <label className="flex min-h-11 min-w-11 cursor-pointer items-center justify-center has-[:disabled]:cursor-not-allowed has-[:disabled]:opacity-60" title={option.label}>
              <input type="checkbox" value={option.value} aria-label={option.label} checked={checked} disabled={disabled} onChange={() => onToggle(option.value)} className="peer sr-only" />
              <span
                aria-hidden
                className="flex size-8 items-center justify-center rounded-full border border-border-strong ring-offset-2 ring-offset-background transition-shadow peer-checked:ring-2 peer-checked:ring-primary peer-focus-visible:ring-2 peer-focus-visible:ring-foreground"
                style={{ backgroundColor: hex }}
              >
                {checked ? <Check className="size-4" style={{ color: inkOn(hex) }} strokeWidth={3} /> : null}
              </span>
            </label>
          </li>
        );
      })}
    </ul>
  );
}

const SHAPES: Record<string, string> = { landscape: "h-12 w-[72px]", portrait: "h-[60px] w-10", square: "size-12" };

/** Orientation as the shape of a frame, with its name beneath. */
function OrientationTiles({ selected, disabled, onToggle }: { selected: string[]; disabled?: boolean; onToggle: (value: string) => void }) {
  return (
    <ul className="flex flex-wrap items-end gap-x-4 gap-y-2">
      {ORIENTATION_OPTIONS.map((option) => {
        const checked = selected.includes(option.value);
        return (
          <li key={option.value}>
            <label className="flex min-h-11 cursor-pointer flex-col items-center gap-1.5 has-[:disabled]:cursor-not-allowed has-[:disabled]:opacity-60">
              <input type="checkbox" value={option.value} checked={checked} disabled={disabled} onChange={() => onToggle(option.value)} className="peer sr-only" />
              <span
                aria-hidden
                className={cn(
                  "flex items-center justify-center rounded-sm border bg-surface transition-colors peer-focus-visible:ring-2 peer-focus-visible:ring-foreground peer-focus-visible:ring-offset-2 peer-focus-visible:ring-offset-background",
                  SHAPES[option.value],
                  checked ? "border-2 border-primary bg-primary/10 text-primary" : "border-border-strong text-transparent hover:border-foreground",
                )}
              >
                <Check className="size-4" strokeWidth={3} />
              </span>
              <span className={cn("text-caption", checked ? "font-medium text-foreground" : "text-muted-foreground")}>{option.label}</span>
            </label>
          </li>
        );
      })}
    </ul>
  );
}

function PriceRange({ query, disabled, onChange }: { query: ArtworkFilterQuery; disabled?: boolean; onChange: (patch: QueryPatch) => void }) {
  const [min, setMin] = React.useState(query.priceMin ?? "");
  const [max, setMax] = React.useState(query.priceMax ?? "");
  const digits = (value: string) => value.replace(/[^\d]/g, "");
  const error = priceRangeError(min, max);
  return (
    <form
      className="mt-2 flex flex-col gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        if (!error) onChange({ priceMin: min || undefined, priceMax: max || undefined });
      }}
    >
      <p className="text-body-sm text-muted-foreground">Or input a range ($)</p>
      <div className="flex items-center gap-2">
        <input value={min} onChange={(event) => setMin(digits(event.target.value))} inputMode="numeric" maxLength={7} aria-invalid={Boolean(error)} aria-label="Minimum price" placeholder="Min" disabled={disabled} className="min-h-11 w-full min-w-0 rounded-full border border-border bg-surface px-4 text-body-sm tabular-nums aria-[invalid=true]:border-destructive" />
        <span aria-hidden className="text-muted-foreground">–</span>
        <input value={max} onChange={(event) => setMax(digits(event.target.value))} inputMode="numeric" maxLength={7} aria-invalid={Boolean(error)} aria-label="Maximum price" placeholder="Max" disabled={disabled} className="min-h-11 w-full min-w-0 rounded-full border border-border bg-surface px-4 text-body-sm tabular-nums aria-[invalid=true]:border-destructive" />
      </div>
      {error ? <p role="alert" className="text-body-sm text-destructive">{error}</p> : null}
      <button type="submit" disabled={disabled} className="focus-ring min-h-11 w-fit rounded-full border border-border-strong px-5 text-body-sm font-medium text-foreground transition-colors enabled:hover:bg-muted disabled:opacity-60">
        Apply
      </button>
    </form>
  );
}

interface ArtworkFilterPanelProps {
  query: ArtworkFilterQuery;
  styleOptions: FilterOption[];
  colorOptions: FilterOption[];
  disabled?: boolean;
  onChange: (patch: QueryPatch) => void;
}

/** The catalog's filters as groups of tick boxes (Artfinder-style): several values per group, any of them matches. */
export function ArtworkFilterPanel({ query, styleOptions, colorOptions, disabled, onChange }: ArtworkFilterPanelProps) {
  const toggle = (field: Field) => (value: string) => onChange({ [field]: toggleListValue(query[field], value) });
  const picked = (field: Field) => listOf(query[field]);
  const customPrice = query.priceMin || query.priceMax ? 1 : 0;
  return (
    <div className="flex flex-col">
      {styleOptions.length ? (
        <Group title="Style" chosen={picked("style").length}>
          <LongList options={styleOptions} selected={picked("style")} label="styles" disabled={disabled} onToggle={toggle("style")} />
        </Group>
      ) : null}
      {colorOptions.length ? (
        <Group title="Colour" chosen={picked("color").length}>
          <Swatches options={colorOptions} selected={picked("color")} disabled={disabled} onToggle={toggle("color")} />
        </Group>
      ) : null}
      <Group title="Orientation" chosen={picked("orientation").length}>
        <OrientationTiles selected={picked("orientation")} disabled={disabled} onToggle={toggle("orientation")} />
      </Group>
      <Group title="Size" chosen={picked("size").length}>
        <TickList options={SIZE_OPTIONS} selected={picked("size")} disabled={disabled} onToggle={toggle("size")} />
      </Group>
      <Group title="Price" chosen={picked("price").length + customPrice}>
        <TickList options={PRICE_BUCKETS} selected={picked("price")} disabled={disabled} onToggle={toggle("price")} />
        <PriceRange key={`${query.priceMin ?? ""}-${query.priceMax ?? ""}`} query={query} disabled={disabled} onChange={onChange} />
      </Group>
      <Group title="Edition" chosen={picked("edition").length}>
        <TickList options={EDITION_OPTIONS} selected={picked("edition")} disabled={disabled} onToggle={toggle("edition")} />
      </Group>
      <Group title="Availability" chosen={picked("availability").length}>
        <TickList options={AVAILABILITY_OPTIONS} selected={picked("availability")} disabled={disabled} onToggle={toggle("availability")} />
      </Group>
      <Group title="Exhibition" chosen={query.exhibition === "yes" ? 1 : 0}>
        <TickBox value="yes" label="In an exhibition" checked={query.exhibition === "yes"} disabled={disabled} onToggle={() => onChange({ exhibition: query.exhibition === "yes" ? undefined : "yes" })} />
        <p className="px-1 pt-1 text-caption text-muted-foreground">Works with an “Explore more” button.</p>
      </Group>
    </div>
  );
}

/** What is filtered right now, one chip per choice; each can be removed on its own. */
export function ActiveFilterChips({ query, onChange, onClear, disabled }: { query: ArtworkFilterQuery; onChange: (patch: QueryPatch) => void; onClear: () => void; disabled?: boolean }) {
  const chips = activeFilterChips(query);
  if (chips.length === 0) return null;
  return (
    <div className="flex flex-wrap items-center gap-2" aria-label="Active filters" role="group">
      {chips.map((chip) => (
        <button
          key={chip.key}
          type="button"
          aria-label={`Remove ${chip.label}`}
          disabled={disabled}
          onClick={() => onChange(chip.remove)}
          className="focus-ring inline-flex min-h-11 items-center gap-1.5 rounded-full border border-border bg-surface px-3.5 text-label text-foreground transition-colors enabled:hover:border-border-strong enabled:hover:bg-muted disabled:opacity-60 sm:min-h-9"
        >
          {chip.label}
          <X aria-hidden className="size-3.5 text-muted-foreground" />
        </button>
      ))}
      <button type="button" onClick={onClear} disabled={disabled} className="focus-ring min-h-11 rounded-sm px-2 text-body-sm text-foreground underline underline-offset-2 disabled:opacity-60 sm:min-h-9">
        Clear all
      </button>
    </div>
  );
}
