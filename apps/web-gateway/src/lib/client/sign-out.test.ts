import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createDeferredClear, signOut } from "./sign-out";

it("goes to /login once the sign-out request is done", async () => {
  const navigate = vi.fn();
  await signOut(() => Promise.resolve({ ok: true }), navigate);
  expect(navigate).toHaveBeenCalledTimes(1);
  expect(navigate).toHaveBeenCalledWith("/login");
});

it("still goes to /login, and resolves, when the sign-out request fails", async () => {
  const navigate = vi.fn();
  await expect(signOut(() => Promise.reject(new Error("network down")), navigate)).resolves.toBeUndefined();
  expect(navigate).toHaveBeenCalledTimes(1);
  expect(navigate).toHaveBeenCalledWith("/login");
});

describe("createDeferredClear", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("does not clear while the old page is still showing, and clears once /login has arrived", () => {
    const clear = vi.fn();
    const gate = createDeferredClear(clear);
    gate.start();
    gate.onPath("/admin");
    expect(clear).not.toHaveBeenCalled();
    gate.onPath("/login");
    expect(clear).toHaveBeenCalledTimes(1);
    gate.onPath("/login");
    expect(clear).toHaveBeenCalledTimes(1);
    expect(gate.isPending()).toBe(false);
  });

  it("clears anyway if the navigation never lands, so a stuck sign-out cannot keep a dead session on screen", () => {
    const clear = vi.fn();
    const gate = createDeferredClear(clear, 3000);
    gate.start();
    vi.advanceTimersByTime(2999);
    expect(clear).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(clear).toHaveBeenCalledTimes(1);
  });

  it("never clears when no sign-out is in progress (a normal visit to /login keeps its session)", () => {
    const clear = vi.fn();
    const gate = createDeferredClear(clear);
    gate.onPath("/login");
    vi.advanceTimersByTime(10_000);
    expect(clear).not.toHaveBeenCalled();
  });
});
