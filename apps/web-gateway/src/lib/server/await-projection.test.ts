import { describe, expect, it } from "vitest";
import { awaitProjection } from "./await-projection";

/** A fake clock: `sleep` advances time instead of waiting, so the tests are instant. */
function clock() {
  let now = 0;
  return { now: () => now, sleep: async (ms: number) => { now += ms; } };
}

describe("awaitProjection", () => {
  it("returns true straight away when the read model already shows the decision", async () => {
    const reads: string[] = [];
    const ok = await awaitProjection(async () => { reads.push("read"); return "verified"; }, (status) => status === "verified", clock());
    expect(ok).toBe(true);
    expect(reads).toHaveLength(1);
  });

  it("keeps reading until the decision shows up", async () => {
    const answers = ["pending", "pending", "verified"];
    const ok = await awaitProjection(async () => answers.shift()!, (status) => status === "verified", { ...clock(), stepMs: 250 });
    expect(ok).toBe(true);
    expect(answers).toHaveLength(0);
  });

  it("gives up after the timeout and says so (the decision itself is already stored)", async () => {
    const c = clock();
    let reads = 0;
    const ok = await awaitProjection(async () => { reads += 1; return "pending"; }, (status) => status === "verified", { ...c, timeoutMs: 1000, stepMs: 250 });
    expect(ok).toBe(false);
    expect(reads).toBeLessThanOrEqual(6);
    expect(c.now()).toBeLessThanOrEqual(1250);
  });

  it("treats a failing read as not yet and keeps trying", async () => {
    let calls = 0;
    const ok = await awaitProjection(async () => { calls += 1; if (calls < 3) throw new Error("upstream busy"); return "verified"; }, (status) => status === "verified", clock());
    expect(ok).toBe(true);
  });
});
