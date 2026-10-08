export type NavigationProgressState = { visible: boolean; progress: number };

export function createNavigationProgress({
  delayMs = 120,
  failsafeMs = 10000,
  tickMs = 200,
  hideMs = 200,
}: { delayMs?: number; failsafeMs?: number; tickMs?: number; hideMs?: number } = {}) {
  let state: NavigationProgressState = { visible: false, progress: 0 };
  let pending = false;
  let progress = 0;
  const timers: { delay?: ReturnType<typeof setTimeout>; failsafe?: ReturnType<typeof setTimeout>; hide?: ReturnType<typeof setTimeout>; tick?: ReturnType<typeof setInterval> } = {};
  const listeners = new Set<(s: NavigationProgressState) => void>();

  const set = (next: NavigationProgressState) => {
    state = next;
    listeners.forEach((l) => l(state));
  };
  const stop = () => {
    clearTimeout(timers.delay);
    clearTimeout(timers.failsafe);
    clearInterval(timers.tick);
  };

  function finish() {
    if (!pending) return;
    pending = false;
    stop();
    if (!state.visible) return;
    set({ visible: true, progress: 1 });
    timers.hide = setTimeout(() => set({ visible: false, progress: 1 }), hideMs);
  }

  return {
    start() {
      if (pending) return;
      pending = true;
      progress = 0;
      clearTimeout(timers.hide);
      if (state.visible || state.progress !== 0) set({ visible: false, progress: 0 });
      timers.delay = setTimeout(() => set({ visible: true, progress }), delayMs);
      timers.tick = setInterval(() => {
        progress += (0.9 - progress) * 0.2;
        if (state.visible) set({ visible: true, progress });
      }, tickMs);
      timers.failsafe = setTimeout(finish, failsafeMs);
    },
    finish,
    subscribe(listener: (s: NavigationProgressState) => void) {
      listeners.add(listener);
      listener(state);
      return () => void listeners.delete(listener);
    },
  };
}
