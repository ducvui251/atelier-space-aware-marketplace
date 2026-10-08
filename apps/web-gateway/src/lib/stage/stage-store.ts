/** hero = copy over the photo, sheet = page scrolled over it, off = no stage (paper look). */
export type StageMode = "hero" | "sheet" | "off";

let mode: StageMode = "hero";
const listeners = new Set<() => void>();

/** Tiny external store for `useSyncExternalStore`. "off" is final for the session: a failed still or a 2g link never comes back. */
export const stageStore = {
  get: () => mode,
  set(next: StageMode) {
    if (mode === "off" || mode === next) return;
    mode = next;
    listeners.forEach((l) => l());
  },
  subscribe(listener: () => void) {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },
};

/** SSR has no scroll or image state yet, so a stage route always starts in the hero. */
export const serverStageMode = (): StageMode => "hero";
