import { describe, expect, it } from "vitest";
import { shipInSequence } from "./bulk-ship";

describe("shipInSequence", () => {
  it("ships the orders one after the other, in the order given, and reports progress", async () => {
    const log: string[] = [];
    const progress: [number, number][] = [];
    const result = await shipInSequence(["a", "b", "c"], async (id) => { log.push(`start ${id}`); await Promise.resolve(); log.push(`end ${id}`); }, (done, total) => progress.push([done, total]));
    expect(log).toEqual(["start a", "end a", "start b", "end b", "start c", "end c"]); // never two at once
    expect(progress).toEqual([[1, 3], [2, 3], [3, 3]]);
    expect(result).toEqual({ shipped: ["a", "b", "c"], failed: [] });
  });

  it("keeps going when one order fails and says which and why", async () => {
    const result = await shipInSequence(["a", "b", "c"], async (id) => { if (id === "b") throw new Error("This order does not belong to the artist"); });
    expect(result.shipped).toEqual(["a", "c"]);
    expect(result.failed).toEqual([{ id: "b", message: "This order does not belong to the artist" }]);
  });

  it("falls back to a generic message for a failure without one, and handles an empty selection", async () => {
    const result = await shipInSequence(["a"], async () => { throw "boom"; });
    expect(result.failed).toEqual([{ id: "a", message: "That didn't work. Try again." }]);
    expect(await shipInSequence([], async () => {})).toEqual({ shipped: [], failed: [] });
  });

  it("ships an id only once even if it was listed twice", async () => {
    const seen: string[] = [];
    await shipInSequence(["a", "a", "b"], async (id) => { seen.push(id); });
    expect(seen).toEqual(["a", "b"]);
  });
});
