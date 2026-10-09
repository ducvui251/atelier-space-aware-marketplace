/** hero = copy over the photo, sheet = page scrolled over it, off = no stage (paper look). */
export type StageMode = "hero" | "sheet" | "off";

/** The hero copy on show (copyRoom null = the pathname's own room) and whether it is up; the travel loop sets it. */
export type StageCopy = { copyRoom: number | null; copyVisible: boolean };

const INITIAL_COPY: StageCopy = { copyRoom: null, copyVisible: true };
let mode: StageMode = "hero";
let copy = INITIAL_COPY;
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((l) => l());

/** Tiny external store for `useSyncExternalStore`. "off" is final for the session: a failed still or a 2g link never comes back. */
export const stageStore = {
  get: () => mode,
  set(next: StageMode) {
    if (mode === "off" || mode === next) return;
    mode = next;
    notify();
  },
  getCopy: () => copy,
  /** Called every frame while travelling: a new snapshot (and a notify) only when something changed. */
  setCopy(copyRoom: number | null, copyVisible: boolean) {
    if (copy.copyRoom === copyRoom && copy.copyVisible === copyVisible) return;
    copy = { copyRoom, copyVisible };
    notify();
  },
  subscribe(listener: () => void) {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },
};

/** Set by the mounted Stage: the door button starts the door shot; `onVeil` runs once the white-out covers the page. */
export const stageActions: { enter: ((onVeil: () => void) => void) | null } = { enter: null };

/** SSR has no scroll or image state yet, so a stage route always starts in the hero. */
export const serverStageMode = (): StageMode => "hero";
/** SSR (and before the first travel tick): the pathname's own copy, visible. */
export const serverStageCopy = () => INITIAL_COPY;
