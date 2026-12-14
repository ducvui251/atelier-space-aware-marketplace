import type { MoodSlug, TasteSignal } from "@atelier/contracts";

// What this browser remembers the visitor doing, for the home page's "Picked for you". Kept in localStorage (it works the
// same signed in or not, and never leaves the browser except with that one request); only the latest MAX_SIGNALS count.

const KEY = "atelier.taste.v1";
export const MAX_SIGNALS = 60;
/** Fired on window after a change, so a "Picked for you" already on screen can refresh. */
export const TASTE_EVENT = "atelier:taste";

export function readSignals(storage: Pick<Storage, "getItem"> | undefined = globalThis.localStorage): TasteSignal[] {
  try {
    const parsed: unknown = JSON.parse(storage?.getItem(KEY) ?? "[]");
    return Array.isArray(parsed) ? (parsed as TasteSignal[]) : [];
  } catch {
    return [];
  }
}

/** Adds one action. Opening the same work again in a row is not counted twice. */
export function addSignal(signal: TasteSignal, storage: Pick<Storage, "getItem" | "setItem"> | undefined = globalThis.localStorage): TasteSignal[] {
  const signals = readSignals(storage);
  const last = signals.at(-1);
  if (last && JSON.stringify(last) === JSON.stringify(signal)) return signals;
  const next = [...signals, signal].slice(-MAX_SIGNALS);
  try {
    storage?.setItem(KEY, JSON.stringify(next));
    globalThis.dispatchEvent?.(new Event(TASTE_EVENT));
  } catch {
    // Private mode or a full store: the picks just learn less.
  }
  return next;
}

export const rememberMood = (mood: MoodSlug) => addSignal({ kind: "mood", mood });
export const rememberArtwork = (kind: "view" | "save" | "cart", artworkId: string) => addSignal({ kind, artworkId });
