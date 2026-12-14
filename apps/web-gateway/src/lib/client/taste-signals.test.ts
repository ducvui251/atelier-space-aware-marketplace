import { describe, expect, it } from "vitest";
import { addSignal, MAX_SIGNALS, readSignals } from "./taste-signals";
import { reasonFor } from "@/components/home/PickedForYou";

function memory() {
  const data = new Map<string, string>();
  return { getItem: (key: string) => data.get(key) ?? null, setItem: (key: string, value: string) => void data.set(key, value) };
}

describe("taste signals", () => {
  it("keeps actions in order, skips an immediate repeat and keeps only the latest ones", () => {
    const store = memory();
    addSignal({ kind: "mood", mood: "calm" }, store);
    addSignal({ kind: "view", artworkId: "a" }, store);
    addSignal({ kind: "view", artworkId: "a" }, store);
    expect(readSignals(store)).toEqual([{ kind: "mood", mood: "calm" }, { kind: "view", artworkId: "a" }]);
    for (let i = 0; i < MAX_SIGNALS + 5; i += 1) addSignal({ kind: "view", artworkId: `w${i}` }, store);
    expect(readSignals(store)).toHaveLength(MAX_SIGNALS);
    expect(readSignals(store).at(-1)).toEqual({ kind: "view", artworkId: `w${MAX_SIGNALS + 4}` });
  });

  it("reads a broken store as empty", () => {
    expect(readSignals({ getItem: () => "{not json" })).toEqual([]);
    expect(readSignals({ getItem: () => null })).toEqual([]);
  });

  it("says why the picks were made", () => {
    expect(reasonFor({ mood: "calm", kind: "save" })).toBe("Because you saved calm works");
    expect(reasonFor({ mood: "dreamy", kind: "mood" })).toBe("Because you explored Dreamy");
    expect(reasonFor({ mood: "warm", kind: "cart" })).toBe("Because you added warm works to your cart");
  });
});
