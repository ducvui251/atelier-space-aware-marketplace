"use client";

import * as React from "react";
import { flushSync } from "react-dom";
import { Moon, Sun } from "lucide-react";
import { cn } from "@/lib/utils";
import { adminThemeCookie, type AdminTheme } from "@/lib/admin-theme";

/**
 * Dark (the work theme) or light (the paper look) for the admin and artist workspaces, kept in one cookie (admin-theme) read on the
 * server so the first paint has no flash. Returns the theme and a toggle that cross-fades the page.
 */
export function useWorkTheme(initial: AdminTheme) {
  const [theme, setTheme] = React.useState<AdminTheme>(initial);
  const toggle = () => {
    const next: AdminTheme = theme === "dark" ? "light" : "dark";
    const apply = () => setTheme(next);
    document.cookie = adminThemeCookie(next);
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return apply();
    // Best: let the browser cross-fade a snapshot of the old page into the new one (0.6 s, see globals.css) — it also
    // covers gradients, charts and images that a per-element colour transition cannot.
    if (document.startViewTransition) {
      document.startViewTransition(() => flushSync(apply));
      return;
    }
    // Fallback (no View Transitions): ease the colours element by element, then drop the class again.
    const root = document.documentElement;
    root.classList.add("theme-fading");
    window.setTimeout(() => root.classList.remove("theme-fading"), 650);
    apply();
  };
  return [theme, toggle] as const;
}

/**
 * A slide switch like the ones on the Config page: on = dark. The tooltip says what a click does, on hover and on keyboard focus.
 */
export function ThemeSwitch({ theme, onToggle }: { theme: AdminTheme; onToggle: () => void }) {
  const dark = theme === "dark";
  const Icon = dark ? Moon : Sun;
  return (
    <div className="group relative shrink-0">
      <button
        type="button"
        role="switch"
        aria-checked={dark}
        aria-label="Dark theme"
        onClick={onToggle}
        className="focus-ring -m-2 flex h-11 w-[60px] items-center justify-center rounded-md"
      >
        <span className={cn("relative h-7 w-12 rounded-full transition-colors duration-150 ease-[cubic-bezier(0.23,1,0.32,1)]", dark ? "bg-foreground" : "bg-foreground/25 ring-1 ring-inset ring-foreground/30")}>
          <span
            className={cn(
              "absolute left-0.5 top-0.5 flex size-6 items-center justify-center rounded-full transition-transform duration-150 ease-[cubic-bezier(0.23,1,0.32,1)]",
              dark ? "translate-x-5 bg-background text-foreground" : "bg-foreground text-background",
            )}
          >
            <Icon className="size-3.5" aria-hidden />
          </span>
        </span>
      </button>
      <span
        role="tooltip"
        className="pointer-events-none absolute right-0 top-full z-50 mt-3 whitespace-nowrap rounded-md bg-foreground px-2.5 py-1.5 text-caption font-medium text-background opacity-0 shadow-lg transition-opacity duration-150 group-focus-within:opacity-100 group-hover:opacity-100"
      >
        {dark ? "Switch to light" : "Switch to dark"}
      </span>
    </div>
  );
}
