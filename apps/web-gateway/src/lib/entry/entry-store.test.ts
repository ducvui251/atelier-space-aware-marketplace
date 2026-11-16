import { beforeEach, describe, expect, it } from "vitest";
import { ARRIVE_MS, DWELL_MS, OPEN_MS, SETTLE_MS, arriveAt, entryActions, entryLine, entryStore } from "./entry-store";

const start = { href: "/exhibitions/a?enter=1", title: "A", imageUrl: "/a.png", count: 12 };
beforeEach(() => entryActions.end());

describe("entry store", () => {
  it("begins, only ever moves progress forward, and caps it below 100 until the room is ready", () => {
    entryActions.begin(start, 1000);
    expect(entryStore.getSnapshot()).toMatchObject({ active: true, title: "A", count: 12, progress: 0, readyAt: null, from: null });
    entryActions.progress(40);
    entryActions.progress(25);
    expect(entryStore.getSnapshot().progress).toBe(40);
    entryActions.progress(100);
    expect(entryStore.getSnapshot().progress).toBe(99);
  });

  it("ready is recorded once; progress after ready is ignored; end clears everything", () => {
    entryActions.begin(start, 1000);
    entryActions.ready(2000);
    entryActions.ready(9000);
    entryActions.progress(60);
    expect(entryStore.getSnapshot()).toMatchObject({ readyAt: 2000, progress: 0 });
    entryActions.end();
    expect(entryStore.getSnapshot().active).toBe(false);
  });

  it("a new entry restarts with a new key; progress and ready with nothing active do nothing", () => {
    entryActions.progress(50);
    entryActions.ready();
    expect(entryStore.getSnapshot().active).toBe(false);
    entryActions.begin(start);
    const first = entryStore.getSnapshot().key;
    entryActions.begin(start);
    expect(entryStore.getSnapshot().key).toBeGreaterThan(first);
  });
});

describe("arriveAt", () => {
  it("waits for ready (null until then)", () => {
    expect(arriveAt({ beganAt: 0, readyAt: null })).toBeNull();
  });

  it("a fast load still waits for the picture to open and dwell, so it never flashes", () => {
    expect(arriveAt({ beganAt: 1000, readyAt: 1100 })).toBe(1000 + OPEN_MS + DWELL_MS);
  });

  it("a slow load dissolves a beat after it is ready", () => {
    expect(arriveAt({ beganAt: 1000, readyAt: 9000 })).toBe(9000 + SETTLE_MS);
    expect(ARRIVE_MS).toBeGreaterThan(0);
  });

  it("with reduced motion there is no opening or dwell to wait for beyond a short beat", () => {
    expect(arriveAt({ beganAt: 1000, readyAt: 1050 }, true)).toBe(1150);
    expect(arriveAt({ beganAt: 1000, readyAt: 5000 }, true)).toBe(5000);
  });
});

describe("entryLine", () => {
  it("says what is happening in plain words, by how far along it is", () => {
    expect(entryLine(0, 12, false, false)).toBe("Opening the doors…");
    expect(entryLine(30, 12, false, false)).toBe("Hanging 12 artworks…");
    expect(entryLine(30, 1, false, false)).toBe("Hanging 1 artwork…");
    expect(entryLine(30, null, false, false)).toBe("Hanging the artworks…");
    expect(entryLine(80, 12, false, false)).toBe("Lighting the room…");
  });

  it("reassures when it is slow, and ends on 'You are in.'", () => {
    expect(entryLine(40, 12, false, true)).toMatch(/large one/);
    expect(entryLine(99, 12, true, true)).toBe("You are in.");
  });

  it("never mentions files", () => {
    for (const p of [0, 20, 50, 90]) expect(entryLine(p, 10, false, false)).not.toMatch(/file/i);
  });
});
