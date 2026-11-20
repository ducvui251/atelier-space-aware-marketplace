"use client";

import { cn } from "@/lib/utils";

export interface SegmentedOption<T extends string> {
  value: T;
  label: string;
  /** A small count shown after the label. */
  badge?: number;
}

/**
 * One rounded track that holds every choice, the picked one filled: the same switch as Original works / Made with AI on
 * /artworks (same sizes, keep it in step with the switch in discovery/FilterableArtworks). Use it where a page shows one set of results at a time; loose separate pills read as unrelated links.
 */
export function SegmentedSwitch<T extends string>({ label, options, value, onChange, className }: { label: string; options: SegmentedOption<T>[]; value: T; onChange: (next: T) => void; className?: string }) {
  return (
    <div role="group" aria-label={label} className={cn("inline-flex w-fit max-w-full items-center overflow-x-auto rounded-full border border-border bg-surface p-1", className)}>
      {options.map((option) => {
        const selected = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            aria-pressed={selected}
            onClick={() => onChange(option.value)}
            className={cn(
              "focus-ring inline-flex min-h-9 shrink-0 items-center gap-2 whitespace-nowrap rounded-full px-4 py-1.5 text-label transition-colors",
              selected ? "bg-foreground text-inverse" : "text-muted-foreground hover:text-foreground",
            )}
          >
            {option.label}
            {option.badge !== undefined ? <span className="text-caption tabular-nums opacity-70">{option.badge}</span> : null}
          </button>
        );
      })}
    </div>
  );
}
