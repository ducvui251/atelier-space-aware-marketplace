import { beforeEach, expect, it, vi } from "vitest";

let stageStore: typeof import("./stage-store").stageStore;

beforeEach(async () => {
  vi.resetModules(); // fresh module state ("hero") per test
  ({ stageStore } = await import("./stage-store"));
});

it('"off" latches: later hero/sheet do not change it', () => {
  stageStore.set("off");
  stageStore.set("hero");
  stageStore.set("sheet");
  expect(stageStore.get()).toBe("off");
});

it("an unchanged value does not notify", () => {
  const listener = vi.fn();
  stageStore.subscribe(listener);
  stageStore.set("hero");
  expect(listener).not.toHaveBeenCalled();
});

it("a real change notifies subscribers", () => {
  const listener = vi.fn();
  stageStore.subscribe(listener);
  stageStore.set("sheet");
  expect(listener).toHaveBeenCalledTimes(1);
  expect(stageStore.get()).toBe("sheet");
});

it("unsubscribed callbacks are not called", () => {
  const listener = vi.fn();
  stageStore.subscribe(listener)();
  stageStore.set("sheet");
  expect(listener).not.toHaveBeenCalled();
});
