/** How long one slide stays before the next one fades in. */
export const AUTOPLAY_MS = 1000;

/** The slide after `current` in the given direction; wraps, and stays on 0 with nothing to move to. */
export function nextIndex(current: number, count: number, step: 1 | -1): number {
  return count <= 1 ? 0 : (current + step + count) % count;
}

/** Autoplay is a courtesy: it yields to keyboard focus inside the card, a hidden tab, reduced motion and data saver (never to a mouse resting on it). */
export function shouldAutoplay(state: { count: number; paused: boolean; hidden: boolean; reducedMotion: boolean; saveData: boolean }): boolean {
  return state.count >= 2 && !state.paused && !state.hidden && !state.reducedMotion && !state.saveData;
}

/** The card's size: ~70svh on phones, nearly a viewport high on desktop. Home's loading skeleton reuses it, so the placeholder is the same shape. */
export const CARD_SIZE = "h-[70svh] min-h-[26rem] lg:h-[clamp(32.5rem,calc(100svh-8rem),64rem)]";
/**
 * Discover on desktop: one viewport tall under the 4rem sheet offset, the text left and centred, the card ~37vw wide on the right.
 * lg:py-0 matters: Section's own lg:py-20 would push the card's foot (its title) below the fold; the card's height leaves the 2rem margins.
 */
export const DISCOVER_SECTION = "lg:flex lg:min-h-[calc(100svh-4rem)] lg:items-center lg:py-0";
export const DISCOVER_GRID = "lg:grid-cols-[minmax(0,1fr)_minmax(0,min(37vw,46rem))] lg:items-center lg:gap-12";

/**
 * The title block over the foot of the card is part of the link, so the step zones must stop above all of it: its bottom
 * padding plus its title clamped to two lines of text-h2 at the largest size (globals.css: a 2.5rem cap, line-height 1.14).
 * carousel.test.ts checks TITLE_LINE_REM against those tokens and the markup against these numbers.
 */
export const TITLE_PAD_REM = 1.5;
export const TITLE_LINES = 2;
export const TITLE_LINE_REM = 2.5 * 1.14;
export const TITLE_STRIP_REM = TITLE_PAD_REM + TITLE_LINES * TITLE_LINE_REM; // 7.2rem
export const ZONE_INSET_REM = Math.ceil(TITLE_STRIP_REM + 0.25); // 8rem: a hair of air above the strip

/** What holds the carousel still while someone looks at it: keyboard focus inside the card. A mouse resting on it never does. */
export type Hold = { keyboard: boolean };
export const NO_HOLD: Hold = { keyboard: false };
export type HoldEvent = { type: "focus"; focusVisible: boolean } | { type: "blur" };

/**
 * Only keyboard focus (`:focus-visible`) holds it: a click that merely gives a button focus never does, so picking a
 * slide by hand can't leave the carousel stuck. The pick itself restarts the timer (the component's `run`).
 */
export function holdAfter(hold: Hold, event: HoldEvent): Hold {
  if (event.type === "blur") return { keyboard: false };
  if (event.type === "focus") return { keyboard: event.focusVisible };
  return hold;
}

export const isHeld = (hold: Hold): boolean => hold.keyboard;
