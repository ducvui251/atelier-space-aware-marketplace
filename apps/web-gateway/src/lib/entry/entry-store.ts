/**
 * The "walk-in" from a card (or the home door) into an exhibition room: one picture stays on screen from the click until the
 * room is standing, instead of a skeleton page, a landing page and a loading card in turn. This is the tiny store that
 * carries it across the route change (the layout holds the overlay, the viewer reports progress into it).
 */
export type EntryRect = { left: number; top: number; width: number; height: number };

export type EntryStart = {
  href: string;
  title: string;
  /** The room's own still when there is one: it is the picture the visitor is about to step into. */
  imageUrl: string;
  count?: number;
  /** Where the picture opens up from (the card's image box); null = it is already full-bleed (the home door). */
  from?: EntryRect | null;
  /** The picture that was on screen where the visitor clicked (already loaded): the overlay starts from it and dissolves into the room still. */
  placeholderUrl?: string;
  /** What Esc does before the room is up; default: back to the page the visitor came from. */
  escape?: () => void;
};

export type EntryState = {
  active: boolean;
  key: number; // changes with every entry, so a second click restarts the overlay
  href: string;
  title: string;
  imageUrl: string;
  count: number | null;
  from: EntryRect | null;
  progress: number; // 0-99 while loading
  beganAt: number;
  readyAt: number | null; // when the viewer reported the room standing
  placeholderUrl: string | null;
  escape: (() => void) | null;
};

const IDLE: EntryState = { active: false, key: 0, href: "", title: "", imageUrl: "", count: null, from: null, progress: 0, beganAt: 0, readyAt: null, placeholderUrl: null, escape: null };

/** How long the picture takes to open up, the least time the visitor waits in the doorway (so a fast load never flashes), and the beat after "ready". */
export const OPEN_MS = 1000;
export const DWELL_MS = 1400;
export const SETTLE_MS = 400;
/** The dissolve into the room, and the longest an entry may hang before it gives up and lets the page show. */
export const ARRIVE_MS = 1300;
export const GIVE_UP_MS = 25_000;
/** After this long a calm line says it is a big room and Esc steps back. */
export const REASSURE_MS = 5_000;

/** When the picture may start dissolving into the room: never before it has opened and dwelled, never before the room is ready. */
export const arriveAt = (s: Pick<EntryState, "beganAt" | "readyAt">, reduced = false): number | null =>
  s.readyAt === null ? null : Math.max(s.beganAt + (reduced ? 150 : OPEN_MS + DWELL_MS), s.readyAt + (reduced ? 0 : SETTLE_MS));

/** The one quiet line under the title: plain words for what is happening, never a file count. */
export function entryLine(progress: number, count: number | null, ready: boolean, slow: boolean): string {
  if (ready) return "You are in.";
  if (slow) return "Still hanging this room. It is a large one.";
  if (progress < 30) return "Opening the doors…";
  if (progress < 75) return count ? `Hanging ${count} artwork${count === 1 ? "" : "s"}…` : "Hanging the artworks…";
  return "Lighting the room…";
}

const preloaded = new Set<string>();
/** Start fetching a room still (a hover or a touch is enough warning) so it is already there when the picture opens. */
export function preloadImage(url: string) {
  if (!url || preloaded.has(url) || typeof Image === "undefined") return;
  preloaded.add(url);
  const image = new Image();
  image.decoding = "async";
  image.src = url;
}

let state = IDLE;
let seq = 0;
const listeners = new Set<() => void>();
const set = (next: EntryState) => {
  state = next;
  listeners.forEach((l) => l());
};

export const entryStore = {
  subscribe(listener: () => void) {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },
  getSnapshot: () => state,
  getServerSnapshot: () => IDLE,
};

export const entryActions = {
  begin(start: EntryStart, now = Date.now()) {
    set({ ...IDLE, active: true, key: ++seq, href: start.href, title: start.title, imageUrl: start.imageUrl, count: start.count ?? null, from: start.from ?? null, beganAt: now, placeholderUrl: start.placeholderUrl ?? null, escape: start.escape ?? null });
  },
  /** The viewer reports how far the room's files have come (0-100); it only ever moves forward. */
  progress(value: number) {
    if (!state.active || state.readyAt !== null) return;
    const next = Math.min(99, Math.max(state.progress, Math.round(value)));
    if (next !== state.progress) set({ ...state, progress: next });
  },
  /** The room is standing; the overlay dissolves once it has dwelled long enough. */
  ready(now = Date.now()) {
    if (!state.active || state.readyAt !== null) return;
    set({ ...state, readyAt: now });
  },
  /** Done (after the dissolve), or given up (Esc, back, a failure, a page with no room): the overlay goes. */
  end() {
    if (state.active) set({ ...IDLE, key: state.key });
  },
};
