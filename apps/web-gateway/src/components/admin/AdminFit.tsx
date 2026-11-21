"use client";

import * as React from "react";
import { cn } from "@/lib/utils";

/**
 * An admin page that fits the screen under the header: its toolbar and pagination keep their height and one `AdminScroll`
 * inside takes the rest and scrolls on its own, so the page itself stays put. It is fluid (the whole column, modest gutters)
 * instead of a centred container, so a wide screen has no empty strips at the sides. (Below `lg` the shell does not fix its
 * height, so this is just a normal page there.)
 */
export function AdminFitPage({ className, ...props }: React.HTMLAttributes<HTMLElement>) {
  return <div className={cn("flex h-full min-h-0 w-full flex-col px-4 py-5 sm:px-6 lg:px-8", className)} {...props} />;
}

/** The part of a fit page that scrolls (the list or table). `resetKey` puts it back at the top when its rows change, e.g. a new page. */
export function AdminScroll({ resetKey, className, children }: { resetKey?: unknown; className?: string; children: React.ReactNode }) {
  const ref = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => {
    ref.current?.scrollTo({ top: 0 });
  }, [resetKey]);
  return (
    <div ref={ref} className={cn("min-h-0 flex-1 overflow-y-auto", className)}>
      {children}
    </div>
  );
}

/** The panel look of a list: one bordered card that holds a header row and the rows (use it as `AdminScroll`'s className). */
export const LIST_PANEL = "rounded-lg border border-border bg-surface";

/** The column titles of a list, stuck to the top of its panel. `className` carries the grid template (and the breakpoint it appears at). */
export function AdminListHeader({ className, labels }: { className: string; labels: ([string] | [string, "right"])[] }) {
  return (
    <div aria-hidden className={cn("sticky top-0 z-10 hidden items-center gap-4 border-b border-border bg-surface-strong px-4 py-2.5 text-metadata uppercase tracking-wide text-muted-foreground", className)}>
      {labels.map(([text, align], i) => (
        <span key={i} className={align === "right" ? "text-right" : undefined}>{text}</span>
      ))}
    </div>
  );
}
