"use client";

import * as React from "react";
import * as DropdownMenu from "@radix-ui/react-dropdown-menu";
import { Check, ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";
import { usePortalContainer } from "@/components/ui/portal-container";

interface FilterSelectProps<T extends string> {
  /** Visible label above the control. Omit it and pass `ariaLabel` for inline filters. */
  label?: string;
  ariaLabel?: string;
  value: T;
  options: { value: T; label: string }[];
  onChange: (value: T) => void;
  disabled?: boolean;
  /** Smaller control for toolbars. */
  compact?: boolean;
  /** Uppercase the first letter of each option (for raw status values). */
  capitalize?: boolean;
  /** Small-caps label style used on the discovery filters. */
  eyebrow?: boolean;
  /** Extra classes for the closed control. */
  className?: string;
}

// Radix radio items dislike an empty-string value, and "" is a real option ("Any ...").
const EMPTY = "__empty__";

/** Rounded dropdown filter — a native <select>'s open list can't be styled. */
export function FilterSelect<T extends string>({ label, ariaLabel, value, options, onChange, disabled, compact, capitalize, eyebrow, className }: FilterSelectProps<T>) {
  const current = options.find((o) => o.value === value);
  // On a storefront glass page the open list must mount inside the stage, or it paints on the paper (white) tokens.
  // The workspaces pass their own container, which wins.
  const own = usePortalContainer();
  const [stage, setStage] = React.useState<HTMLElement | null>(null);
  const onStage = !own && stage !== null;
  return (
    // data-reveal-stagger: on the stage the label and the glass trigger reveal on their own, so the trigger frosts all along
    <div data-reveal-stagger="" className="flex flex-col gap-1.5">
      {label ? <span className={eyebrow ? "eyebrow" : "text-label text-foreground"}>{label}</span> : null}
      <DropdownMenu.Root onOpenChange={(open) => open && setStage(document.querySelector<HTMLElement>('[data-stage="sheet"], [data-stage="hero"]'))}>
        <DropdownMenu.Trigger
          disabled={disabled}
          aria-label={ariaLabel ?? label}
          className={cn(
            "focus-ring flex items-center justify-between gap-3 rounded-full border border-border bg-surface text-foreground transition-colors hover:bg-muted disabled:cursor-not-allowed disabled:opacity-60",
            compact ? "h-10 min-w-36 px-4 text-body-sm" : "h-11 min-w-40 px-5 text-body",
            capitalize && "capitalize",
            className,
          )}
        >
          <span className="truncate text-left">{current?.label}</span>
          <ChevronDown className="size-4 shrink-0 text-muted-foreground" />
        </DropdownMenu.Trigger>
        <DropdownMenu.Portal container={own ?? stage ?? undefined}>
          {/* "stage-sheet" carries the glass tokens; display:contents so the wrapper itself takes no part in the layout */}
          <div className={onStage ? "stage-sheet" : undefined} style={{ display: "contents" }}>
          <DropdownMenu.Content
            align="start"
            sideOffset={6}
            className="z-50 max-h-80 [scrollbar-color:var(--border-strong)_transparent] [scrollbar-width:thin] min-w-[var(--radix-dropdown-menu-trigger-width)] origin-[var(--radix-dropdown-menu-content-transform-origin)] overflow-y-auto rounded-2xl border border-border bg-surface p-1.5 shadow-md duration-150 data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95 data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=closed]:zoom-out-95"
          >
            <DropdownMenu.RadioGroup value={value === "" ? EMPTY : value} onValueChange={(v) => onChange((v === EMPTY ? "" : v) as T)}>
              {options.map((o) => (
                <DropdownMenu.RadioItem
                  key={o.value}
                  value={o.value === "" ? EMPTY : o.value}
                  className={cn(
                    "flex cursor-pointer items-center justify-between gap-3 rounded-full px-4 py-2 text-foreground outline-none data-[highlighted]:bg-muted data-[state=checked]:font-medium",
                    compact ? "text-body-sm" : "text-body",
                    capitalize && "capitalize",
                  )}
                >
                  {o.label}
                  <DropdownMenu.ItemIndicator>
                    <Check className="size-4" />
                  </DropdownMenu.ItemIndicator>
                </DropdownMenu.RadioItem>
              ))}
            </DropdownMenu.RadioGroup>
          </DropdownMenu.Content>
          </div>
        </DropdownMenu.Portal>
      </DropdownMenu.Root>
    </div>
  );
}
