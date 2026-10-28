import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { NextRequest } from "next/server";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { GET } from "./route";

const id = "3f2b8c1e-5d4a-4e6b-9a7c-1b2d3e4f5a6b";
const bytes = new Uint8Array(1000).map((_, i) => i % 251);
let dir: string;

beforeAll(() => {
  dir = mkdtempSync(join(tmpdir(), "music-test-"));
  process.env.MUSIC_DIR = dir;
  writeFileSync(join(dir, `${id}.mp3`), bytes);
});
afterAll(() => {
  delete process.env.MUSIC_DIR;
  rmSync(dir, { recursive: true, force: true });
});

const call = (value: string, range?: string) =>
  GET(new NextRequest(`http://localhost/api/media/music/${value}`, { headers: range ? { range } : {} }), { params: Promise.resolve({ id: value }) });

describe("GET /api/media/music/[id]", () => {
  it("serves the whole file with long-lived caching and range support advertised", async () => {
    const res = await call(id);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("audio/mpeg");
    expect(res.headers.get("accept-ranges")).toBe("bytes");
    expect(res.headers.get("cache-control")).toBe("public, max-age=31536000, immutable");
    expect(new Uint8Array(await res.arrayBuffer())).toEqual(bytes);
  });

  it("serves exactly the bytes asked for with 206 and Content-Range", async () => {
    const res = await call(id, "bytes=0-9");
    expect(res.status).toBe(206);
    expect(res.headers.get("content-range")).toBe("bytes 0-9/1000");
    expect(new Uint8Array(await res.arrayBuffer())).toEqual(bytes.slice(0, 10));
    const tail = await call(id, "bytes=-100");
    expect(tail.headers.get("content-range")).toBe("bytes 900-999/1000");
  });

  it("answers 416 for a range past the end", async () => {
    const res = await call(id, "bytes=99999-");
    expect(res.status).toBe(416);
    expect(res.headers.get("content-range")).toBe("bytes */1000");
  });

  it("answers 404 for a missing track and for anything that is not an id", async () => {
    expect((await call("00000000-0000-4000-8000-000000000000")).status).toBe(404);
    expect((await call("..%2F..%2Fetc%2Fpasswd")).status).toBe(404);
    expect((await call("abc")).status).toBe(404);
  });
});
