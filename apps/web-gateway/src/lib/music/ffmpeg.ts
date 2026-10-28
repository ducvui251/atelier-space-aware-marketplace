import { spawn } from "node:child_process";

const TIMEOUT_MS = 90_000;
/** Ten minutes of 192 kbps is 14.4 MB, which stays under MUSIC_OUTPUT_MAX_BYTES (15 MiB): a longer file is cut, never refused for its size. */
export const MAX_TRACK_SECONDS = 600;

/** Any supported audio file to a 192 kbps, 48 kHz MP3 without tags, capped at MAX_TRACK_SECONDS. ffmpeg runs without a shell. */
export function convertToMp3(
  inputPath: string,
  outputPath: string,
  deps: { spawnFn?: typeof spawn; timeoutMs?: number } = {},
): Promise<void> {
  const args = ["-y", "-i", inputPath, "-vn", "-map_metadata", "-1", "-t", String(MAX_TRACK_SECONDS), "-c:a", "libmp3lame", "-b:a", "192k", "-ar", "48000", outputPath];
  return new Promise((resolve, reject) => {
    const child = (deps.spawnFn ?? spawn)("ffmpeg", args, { stdio: "ignore" });
    const timer = setTimeout(() => {
      child.kill("SIGKILL");
      reject(new Error("ffmpeg timed out"));
    }, deps.timeoutMs ?? TIMEOUT_MS);
    child.on("error", (error) => {
      clearTimeout(timer);
      reject(error);
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      if (code === 0) resolve();
      else reject(new Error(`ffmpeg exited with ${code}`));
    });
  });
}

let queue: Promise<unknown> = Promise.resolve();

/** One conversion at a time: a 60 MB FLAC is heavy, and two at once would starve the site of memory. */
export function withConversionLock<T>(job: () => Promise<T>): Promise<T> {
  const run = queue.then(job, job);
  queue = run.catch(() => {});
  return run;
}
