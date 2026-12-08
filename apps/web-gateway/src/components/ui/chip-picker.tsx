"use client";

import * as React from "react";
import { cn } from "@/lib/utils";

export interface ChipOption {
  value: string;
  label?: string;
  /** A colour to draw beside the label (for colour choices). */
  swatch?: string;
}

/** Pick several from a short list: each choice is a toggle button. Once `max` are picked the rest wait until one is let go. */
export function ChipPicker({ options, value, onChange, max, label, invalid, tone }: { options: ChipOption[]; value: string[]; onChange: (next: string[]) => void; max?: number; label: string; invalid?: boolean; tone?: "suggested" }) {
  const full = max !== undefined && value.length >= max;
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-2">
      {options.map((option) => {
        const on = value.includes(option.value);
        return (
          <button
            key={option.value}
            type="button"
            aria-pressed={on}
            disabled={!on && full}
            onClick={() => onChange(on ? value.filter((entry) => entry !== option.value) : [...value, option.value])}
            className={cn(
              "focus-ring inline-flex h-9 items-center gap-2 rounded-full border px-3.5 text-body-sm transition-colors duration-150 disabled:cursor-not-allowed disabled:opacity-40",
              on ? "border-foreground bg-foreground/10 font-medium text-foreground" : "border-border bg-surface text-muted-foreground hover:text-foreground",
              tone === "suggested" && (on ? "border-accent bg-accent/50 font-semibold text-foreground ring-2 ring-accent" : "border-accent bg-accent/15 text-foreground hover:bg-accent/30"),
              invalid && !on && "border-destructive",
            )}
          >
            {option.swatch ? <span aria-hidden className="size-3.5 rounded-full border border-border" style={{ background: option.swatch }} /> : null}
            {option.label ?? option.value}
          </button>
        );
      })}
    </div>
  );
}
