"use client";

import Link from "next/link";
import { MOODS, type MoodSlug } from "@atelier/contracts";
import { searchString, type ArtworkFilterQuery } from "@/lib/artwork-filters";
import { rememberMood } from "@/lib/client/taste-signals";
import { cn } from "@/lib/utils";

/** Above a mood's works: jump to another mood without losing the other filters. */
export function MoodSwitchBar({ query, current }: { query: ArtworkFilterQuery; current: MoodSlug }) {
  return (
    <nav aria-label="Switch mood" className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
      {MOODS.map(({ slug, label }) => (
        <Link
          key={slug}
          href={`/artworks${searchString({ ...query, mood: slug, page: undefined })}`}
          onClick={() => slug !== current && rememberMood(slug)}
          aria-current={slug === current ? "page" : undefined}
          className={cn(
            "focus-ring shrink-0 rounded-full border px-4 py-1.5 text-body-sm transition-colors",
            slug === current ? "border-foreground bg-foreground text-inverse" : "border-border text-muted-foreground hover:border-foreground/40 hover:text-foreground",
          )}
        >
          {label}
        </Link>
      ))}
    </nav>
  );
}
