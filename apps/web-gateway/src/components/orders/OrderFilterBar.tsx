"use client";

import { cn } from "@/lib/utils";
import { BUYER_STATUS, type OrderFilter } from "@/lib/order-stage";

const DOT = {
  warning: "bg-warning",
  accent: "bg-accent",
  success: "bg-success",
  neutral: "bg-muted-foreground",
  destructive: "bg-destructive",
} as const;

const CHIPS: { key: OrderFilter; label: string; dot: keyof typeof DOT }[] = [
  { key: "all", label: "All", dot: "neutral" },
  { key: "awaiting", label: BUYER_STATUS.pending.label, dot: BUYER_STATUS.pending.variant },
  { key: "toShip", label: BUYER_STATUS.paid.label, dot: BUYER_STATUS.paid.variant },
  { key: "shipped", label: BUYER_STATUS.shipped.label, dot: BUYER_STATUS.shipped.variant },
  { key: "completed", label: BUYER_STATUS.completed.label, dot: BUYER_STATUS.completed.variant },
  { key: "cancelled", label: BUYER_STATUS.cancelled.label, dot: BUYER_STATUS.cancelled.variant },
  { key: "reported", label: "Reported", dot: "destructive" },
];

export function OrderFilterBar({
  counts,
  value,
  onChange,
}: {
  counts: Record<OrderFilter, number>;
  value: OrderFilter;
  onChange: (f: OrderFilter) => void;
}) {
  return (
    <div role="tablist" aria-label="Filter orders" className="mb-6 flex flex-wrap gap-2">
      {CHIPS.map((c) => {
        const selected = c.key === value;
        return (
          <button
            key={c.key}
            type="button"
            role="tab"
            aria-selected={selected}
            onClick={() => onChange(c.key)}
            className={cn(
              "focus-ring inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-body-sm transition-colors",
              selected ? "border-primary bg-primary text-primary-foreground" : "border-border bg-surface text-foreground hover:bg-muted",
              !selected && counts[c.key] === 0 && "text-muted-foreground",
            )}
          >
            <span aria-hidden className={cn("size-2 rounded-full", DOT[c.dot])} />
            {c.label}
            <span className="tabular-nums">{counts[c.key]}</span>
          </button>
        );
      })}
    </div>
  );
}
