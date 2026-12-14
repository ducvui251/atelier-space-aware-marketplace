"use client";

import * as React from "react";
import Link from "next/link";
import Image from "next/image";
import { ArrowRight, ChevronDown } from "lucide-react";
import { MOODS, type MoodSlug } from "@atelier/contracts";
import type { Artwork } from "@/types";
import { ArtworkGrid, ArtworkGridSkeleton } from "@/components/artwork/ArtworkGrid";
import { Button } from "@/components/ui/button";
import { rememberMood } from "@/lib/client/taste-signals";
import { cn } from "@/lib/utils";

export interface MoodTile {
  mood: MoodSlug;
  /** Works for sale with this mood; null when the count could not be read. */
  count: number | null;
  imageUrl: string | null;
  coverTitle: string | null;
}

/** Shown when a mood has no cover picture (or the recommendation service could not be reached). */
const FALLBACK: Record<MoodSlug, string> = {
  calm: "from-[#6f8a8f] to-[#2f4247]",
  warm: "from-[#b56a3c] to-[#4a2618]",
  energetic: "from-[#c23b4b] to-[#3d1f5c]",
  dramatic: "from-[#3a3a46] to-[#0d0d12]",
  nostalgic: "from-[#9b8461] to-[#3b3022]",
  dreamy: "from-[#a597c7] to-[#3e3a63]",
};

/** How many works the list under the tiles adds per "Show more" (two rows of four). */
export const MOOD_LIST_STEP = 8;

interface MoodList {
  mood: MoodSlug;
  items: Artwork[];
  /** Catalogue pages already fetched (the search API answers 18 a page). */
  page: number;
  totalPages: number;
  total: number;
  shown: number;
  loading: boolean;
  failed: boolean;
}

async function searchMood(mood: MoodSlug, page: number): Promise<{ items: Artwork[]; total: number; totalPages: number }> {
  const response = await fetch(`/api/artworks/search?mood=${mood}&availability=available&page=${page}`, { credentials: "same-origin" });
  if (!response.ok) throw new Error(`search returned ${response.status}`);
  return response.json();
}

/**
 * Home "Browse by mood": a feeling first, for visitors who do not know artist or movement names. Picking a tile lists
 * that mood's works for sale right under the tiles (best fit first), without leaving the home page; picking it again
 * closes the list. Each pick is also the first thing "Picked for you" learns from.
 */
export function MoodTiles({ tiles }: { tiles: MoodTile[] }) {
  const byMood = new Map(tiles.map((tile) => [tile.mood, tile]));
  const [list, setList] = React.useState<MoodList | null>(null);
  const latest = React.useRef<MoodSlug | null>(null);
  const listRef = React.useRef<HTMLDivElement>(null);

  async function choose(mood: MoodSlug, options: { remember?: boolean } = {}) {
    if (list?.mood === mood && options.remember !== false) {
      latest.current = null;
      return setList(null);
    }
    if (options.remember !== false) rememberMood(mood);
    latest.current = mood;
    setList({ mood, items: [], page: 0, totalPages: 1, total: 0, shown: MOOD_LIST_STEP, loading: true, failed: false });
    requestAnimationFrame(() => listRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" }));
    try {
      const result = await searchMood(mood, 1);
      if (latest.current === mood) setList({ mood, items: result.items, page: 1, totalPages: result.totalPages, total: result.total, shown: MOOD_LIST_STEP, loading: false, failed: false });
    } catch {
      if (latest.current === mood) setList((current) => current && { ...current, loading: false, failed: true });
    }
  }

  function retry(mood: MoodSlug) {
    setList(null);
    return choose(mood, { remember: false });
  }

  async function showMore() {
    if (!list) return;
    const shown = list.shown + MOOD_LIST_STEP;
    if (shown <= list.items.length || list.page >= list.totalPages) return setList({ ...list, shown });
    setList({ ...list, loading: true });
    try {
      const result = await searchMood(list.mood, list.page + 1);
      if (latest.current === list.mood) setList({ ...list, items: [...list.items, ...result.items], page: list.page + 1, shown, loading: false });
    } catch {
      if (latest.current === list.mood) setList({ ...list, loading: false, failed: true });
    }
  }

  const current = list ? MOODS.find((mood) => mood.slug === list.mood) : undefined;
  const visible = list ? list.items.slice(0, list.shown) : [];
  const more = list ? list.shown < list.total : false;

  return (
    <div>
      <div data-reveal-stagger="" className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-3">
        {MOODS.map(({ slug, label, description }) => {
          const tile = byMood.get(slug);
          const selected = list?.mood === slug;
          return (
            <button
              key={slug}
              type="button"
              onClick={() => void choose(slug)}
              aria-pressed={selected}
              aria-controls="mood-works"
              className={cn(
                `group focus-ring relative flex aspect-[4/3] flex-col justify-end overflow-hidden rounded-lg bg-gradient-to-br text-left ${FALLBACK[slug]}`,
                selected && "ring-2 ring-on-image ring-offset-2 ring-offset-transparent",
                list && !selected && "opacity-70 hover:opacity-100",
              )}
            >
              {tile?.imageUrl ? (
                <Image
                  src={tile.imageUrl}
                  alt=""
                  fill
                  sizes="(max-width: 1024px) 50vw, 33vw"
                  className="object-cover transition-transform duration-normal [transition-timing-function:var(--ease-out)] group-hover:scale-[1.04]"
                />
              ) : null}
              <div className="absolute inset-0 bg-gradient-to-t from-ink/80 via-ink/20 to-transparent" />
              <div className="relative p-4 text-on-image sm:p-5">
                {tile?.count ? <p className="eyebrow text-on-image/70">{tile.count.toLocaleString("en-US")} works</p> : null}
                <div className="mt-1 flex items-center gap-2">
                  <h3 className="font-display text-h3 text-on-image">{label}</h3>
                  <ChevronDown className={cn("size-4 text-on-image/80 transition-transform duration-normal", selected && "rotate-180")} aria-hidden />
                </div>
                <p className="mt-1 line-clamp-2 text-body-sm text-on-image/80">{description}</p>
              </div>
            </button>
          );
        })}
      </div>

      <div id="mood-works" ref={listRef} aria-live="polite" className="scroll-mt-24">
        {list && current ? (
          <div className="mt-10">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
              <div>
                <h3 className="font-display text-h2 text-foreground">{current.label} works</h3>
                <p className="mt-1 text-body-sm text-muted-foreground">
                  {list.loading && list.items.length === 0 ? "Finding works…" : list.failed && list.items.length === 0 ? "\u00a0" : `${list.total.toLocaleString("en-US")} works for sale, closest to the feeling first.`}
                </p>
              </div>
              <Button variant="ghost" asChild>
                <Link href={`/artworks?mood=${current.slug}`}>
                  Filter by size, colour or price
                  <ArrowRight className="size-4" />
                </Link>
              </Button>
            </div>
            <div className="mt-6">
              {list.items.length === 0 && list.loading ? (
                <ArtworkGridSkeleton count={4} />
              ) : list.failed && list.items.length === 0 ? (
                <div role="alert" className="flex flex-wrap items-center gap-3 text-body-sm text-muted-foreground">
                  <span>Couldn&apos;t load these works right now.</span>
                  <Button variant="outline" size="sm" onClick={() => void retry(list.mood)}>Try again</Button>
                </div>
              ) : visible.length === 0 ? (
                <p className="text-body-sm text-muted-foreground">No works for sale with this mood yet.</p>
              ) : (
                <ArtworkGrid artworks={visible} columns={4} />
              )}
            </div>
            {more && visible.length > 0 ? (
              <div className="mt-8 flex justify-center">
                <Button variant="outline" onClick={() => void showMore()} disabled={list.loading}>
                  {list.loading ? "Loading…" : "Show more"}
                </Button>
              </div>
            ) : null}
          </div>
        ) : null}
      </div>
    </div>
  );
}
