"use client";

import { useEffect, useReducer, useState } from "react";
import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import type { TopViewedItem } from "@/lib/gateway/top-viewed";
import { ArtworkImage } from "@/components/artwork/ArtworkImage";
import { cn, formatPrice } from "@/lib/utils";
import { displayableImageUrl } from "@/lib/image-hosts";
import { AUTOPLAY_MS, CARD_SIZE, NO_HOLD, TITLE_PAD_REM, ZONE_INSET_REM, holdAfter, isHeld, nextIndex, shouldAutoplay } from "./carousel";

const viewsLabel = (views: number | null) =>
  views === null ? "Featured" : `Most viewed · ${views.toLocaleString("en-US")} ${views === 1 ? "view" : "views"}`;

// the left and right thirds of the picture step back and forth (real buttons, named for screen readers); the middle stays the link.
// They stop above the whole title block (inline `bottom`: ZONE_INSET_REM, derived from the title's padding and clamped lines in
// carousel.ts), which is part of the link. The chevron only fades in under a mouse or keyboard focus, never on touch.
const zone =
  "focus-ring group/zone absolute top-0 z-10 flex w-[35%] items-center focus-visible:-outline-offset-4!";
const chevron =
  "inline-flex rounded-full bg-ink/35 p-1.5 text-on-image opacity-0 transition-opacity group-hover/zone:opacity-100 group-focus-visible/zone:opacity-100";

/**
 * Home's "most viewed" showcase: a tall card filled edge to edge by one artwork at a time, its title over a soft scrim at
 * the foot, cross-fading every AUTOPLAY_MS. Click the left or right of the picture to step back or forward, the middle
 * to open the artwork. It keeps running under a resting mouse and stands still only while keyboard focus is in it, in a
 * hidden tab, and with reduced motion or data saver; a manual step restarts the timer. The root is one reveal leaf. Artist, price and
 * views live in each link's label, not on the card.
 */
export function TopViewedCarousel({ items }: { items: TopViewedItem[] }) {
  const count = items.length;
  const [index, setIndex] = useState(0);
  const [run, setRun] = useState(0); // bumped by every manual pick: the timer starts over, even on the slide already shown
  const [hold, dispatchHold] = useReducer(holdAfter, NO_HOLD);
  const [hidden, setHidden] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(true); // assumed until read: nothing moves before hydration
  const [saveData, setSaveData] = useState(false);

  useEffect(() => {
    setReducedMotion(matchMedia("(prefers-reduced-motion: reduce)").matches);
    setSaveData((navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData === true);
    const sync = () => setHidden(document.visibilityState === "hidden");
    sync();
    document.addEventListener("visibilitychange", sync);
    return () => document.removeEventListener("visibilitychange", sync);
  }, []);

  const autoplay = shouldAutoplay({ count, paused: isHeld(hold), hidden, reducedMotion, saveData });
  // one timer per slide: a change of slide, a manual pick or any flag re-arms it, and the cleanup leaves none behind
  useEffect(() => {
    if (!autoplay) return;
    const t = setTimeout(() => setIndex((i) => nextIndex(i, count, 1)), AUTOPLAY_MS);
    return () => clearTimeout(t);
  }, [autoplay, index, run, count]);

  if (count === 0) return null;
  const current = index < count ? index : 0;
  const multi = count > 1;
  const pick = (i: number) => {
    setIndex(i);
    setRun((r) => r + 1);
  };
  const go = (step: 1 | -1) => pick(nextIndex(current, count, step));

  return (
    <div
      role="region"
      aria-label={items.every((i) => i.views === null) ? "Featured artworks" : "Most viewed artworks"}
      aria-roledescription={multi ? "carousel" : undefined}
      className={cn("relative overflow-hidden rounded-lg bg-muted ring-1 ring-border", CARD_SIZE)}
      onFocus={(e) => dispatchHold({ type: "focus", focusVisible: e.target.matches(":focus-visible") })} // a click's focus is not keyboard focus
      onBlur={(e) => e.currentTarget.contains(e.relatedTarget) || dispatchHold({ type: "blur" })}
      onKeyDown={(e) => {
        // from a button only: on the slide's link the slide would turn inert under the focus
        if (!multi || e.altKey || e.ctrlKey || e.metaKey || !(e.target as HTMLElement).closest("button")) return;
        if (e.key === "ArrowLeft") go(-1);
        else if (e.key === "ArrowRight") go(1);
      }}
    >
      <div className="grid h-full grid-rows-[minmax(0,1fr)]" aria-live={autoplay ? "off" : "polite"}>
        {items.map((item, i) => {
          const active = i === current;
          return (
            <div
              key={item.id}
              role={multi ? "group" : undefined}
              aria-roledescription={multi ? "slide" : undefined}
              aria-label={multi ? `${i + 1} of ${count}` : undefined}
              aria-hidden={active ? undefined : true}
              inert={!active}
              className={cn("col-start-1 row-start-1 min-h-0 transition-opacity duration-300", active ? "opacity-100" : "pointer-events-none opacity-0")}
            >
              <Link
                href={`/artworks/${item.id}`}
                aria-label={`${item.title} by ${item.artist}, ${formatPrice(item.price, item.currency)}, ${viewsLabel(item.views)}`}
                className="focus-ring relative block h-full w-full focus-visible:-outline-offset-4!"
              >
                <ArtworkImage
                  src={displayableImageUrl(item.imageUrl)}
                  alt=""
                  fill
                  quality={85}
                  sizes="(min-width: 1024px) 37vw, 100vw"
                  className="object-cover object-[center_25%]" // faces sit in the upper part of a portrait: crop from the bottom
                />
                <div
                  className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-ink/80 via-ink/40 to-transparent px-5 pt-24 sm:px-6"
                  style={{ paddingBottom: `${TITLE_PAD_REM}rem` }}
                >
                  <p className="line-clamp-2 text-balance font-display text-h2 text-on-image">{item.title}</p>
                </div>
              </Link>
            </div>
          );
        })}
      </div>

      {multi ? (
        <>
          <button type="button" className={cn(zone, "left-0 cursor-w-resize justify-start pl-3")} style={{ bottom: `${ZONE_INSET_REM}rem` }} onClick={() => go(-1)}>
            <span className="sr-only">Previous artwork</span>
            <span className={chevron} aria-hidden>
              <ChevronLeft className="size-6" />
            </span>
          </button>
          <button type="button" className={cn(zone, "right-0 cursor-e-resize justify-end pr-3")} style={{ bottom: `${ZONE_INSET_REM}rem` }} onClick={() => go(1)}>
            <span className="sr-only">Next artwork</span>
            <span className={chevron} aria-hidden>
              <ChevronRight className="size-6" />
            </span>
          </button>
        </>
      ) : null}
    </div>
  );
}
