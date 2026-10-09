import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createNavigationProgress } from "./navigation-progress";

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

function setup() {
  const nav = createNavigationProgress();
  const states: { visible: boolean; progress: number }[] = [];
  nav.subscribe((s) => states.push(s));
  const last = () => states[states.length - 1];
  return { nav, states, last };
}

it("a navigation finished before 120 ms is never visible", () => {
  const { nav, states } = setup();
  nav.start();
  vi.advanceTimersByTime(119);
  nav.finish();
  vi.advanceTimersByTime(20000);
  expect(states.some((s) => s.visible)).toBe(false);
});

it("becomes visible after 120 ms of pending", () => {
  const { nav, last } = setup();
  nav.start();
  vi.advanceTimersByTime(119);
  expect(last().visible).toBe(false);
  vi.advanceTimersByTime(1);
  expect(last().visible).toBe(true);
});

it("progress rises but stays below 0.9 while pending", () => {
  const { nav, last } = setup();
  nav.start();
  vi.advanceTimersByTime(400);
  const early = last().progress;
  expect(early).toBeGreaterThan(0);
  vi.advanceTimersByTime(8000);
  expect(last().progress).toBeGreaterThan(early);
  expect(last().progress).toBeLessThan(0.9);
});

it("finish sets progress to 1 and hides after hideMs", () => {
  const { nav, last } = setup();
  nav.start();
  vi.advanceTimersByTime(500);
  nav.finish();
  expect(last()).toEqual({ visible: true, progress: 1 });
  vi.advanceTimersByTime(199);
  expect(last().visible).toBe(true);
  vi.advanceTimersByTime(1);
  expect(last().visible).toBe(false);
  expect(vi.getTimerCount()).toBe(0);
});

it("start while pending does not reset the progress", () => {
  const { nav, last } = setup();
  nav.start();
  vi.advanceTimersByTime(1000);
  const before = last().progress;
  const timers = vi.getTimerCount();
  nav.start();
  expect(last().progress).toBe(before);
  expect(vi.getTimerCount()).toBe(timers);
});

it("the failsafe finishes a navigation that never completes after 10 s", () => {
  const { nav, last } = setup();
  nav.start();
  vi.advanceTimersByTime(9999);
  expect(last().progress).toBeLessThan(0.9);
  vi.advanceTimersByTime(1);
  expect(last().progress).toBe(1);
  vi.advanceTimersByTime(200);
  expect(last().visible).toBe(false);
  expect(vi.getTimerCount()).toBe(0);
});

it("unsubscribe stops notifications", () => {
  const nav = createNavigationProgress();
  const listener = vi.fn();
  const off = nav.subscribe(listener);
  listener.mockClear();
  off();
  nav.start();
  vi.advanceTimersByTime(1000);
  nav.finish();
  expect(listener).not.toHaveBeenCalled();
});

it("a new start after finishing begins a fresh cycle at 0", () => {
  const { nav, last } = setup();
  nav.start();
  vi.advanceTimersByTime(1000);
  nav.finish();
  vi.advanceTimersByTime(300);
  nav.start();
  expect(last()).toEqual({ visible: false, progress: 0 });
  vi.advanceTimersByTime(120);
  expect(last().visible).toBe(true);
  expect(last().progress).toBeLessThan(0.5);
});
