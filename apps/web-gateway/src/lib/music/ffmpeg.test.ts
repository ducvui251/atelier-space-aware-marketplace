import { EventEmitter } from "node:events";
import { describe, expect, it, vi } from "vitest";
import { MUSIC_OUTPUT_MAX_BYTES } from "@atelier/contracts";
import { MAX_TRACK_SECONDS, convertToMp3, withConversionLock } from "./ffmpeg";

/** A fake child process that ends when the test says so. */
function fakeChild() {
  const child = new EventEmitter() as EventEmitter & { kill: ReturnType<typeof vi.fn> };
  child.kill = vi.fn();
  return child;
}

describe("convertToMp3", () => {
  it("runs ffmpeg with the fixed arguments and resolves on exit 0", async () => {
    const child = fakeChild();
    const spawnFn = vi.fn(() => child);
    const done = convertToMp3("in.flac", "out.mp3", { spawnFn: spawnFn as never });
    child.emit("close", 0);
    await done;
    expect(spawnFn).toHaveBeenCalledWith(
      "ffmpeg",
      ["-y", "-i", "in.flac", "-vn", "-map_metadata", "-1", "-t", "600", "-c:a", "libmp3lame", "-b:a", "192k", "-ar", "48000", "out.mp3"],
      expect.anything(),
    );
  });

  it("rejects when ffmpeg exits with an error, or cannot start", async () => {
    const failed = fakeChild();
    const first = convertToMp3("in", "out", { spawnFn: (() => failed) as never });
    failed.emit("close", 1);
    await expect(first).rejects.toThrow();
    const missing = fakeChild();
    const second = convertToMp3("in", "out", { spawnFn: (() => missing) as never });
    missing.emit("error", new Error("ENOENT"));
    await expect(second).rejects.toThrow();
  });

  it("kills ffmpeg and rejects when it takes too long", async () => {
    const child = fakeChild();
    await expect(convertToMp3("in", "out", { spawnFn: (() => child) as never, timeoutMs: 10 })).rejects.toThrow(/timed out/i);
    expect(child.kill).toHaveBeenCalled();
  });
});

describe("track length cap", () => {
  it("always fits the converted-file size cap at 192 kbps, so a long track is cut rather than refused", () => {
    expect(MAX_TRACK_SECONDS * (192_000 / 8)).toBeLessThanOrEqual(MUSIC_OUTPUT_MAX_BYTES);
  });
});

describe("withConversionLock", () => {
  it("runs jobs one after the other", async () => {
    const order: string[] = [];
    let releaseFirst!: () => void;
    const first = withConversionLock(() => new Promise<void>((resolve) => { order.push("first start"); releaseFirst = () => { order.push("first end"); resolve(); }; }));
    const second = withConversionLock(async () => { order.push("second start"); });
    await Promise.resolve();
    expect(order).toEqual(["first start"]);
    releaseFirst();
    await Promise.all([first, second]);
    expect(order).toEqual(["first start", "first end", "second start"]);
  });

  it("keeps going after a job fails", async () => {
    await expect(withConversionLock(async () => { throw new Error("boom"); })).rejects.toThrow("boom");
    await expect(withConversionLock(async () => "ok")).resolves.toBe("ok");
  });
});
