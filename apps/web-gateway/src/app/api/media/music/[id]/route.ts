import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { Readable } from "node:stream";
import type { NextRequest } from "next/server";
import { parseRange } from "@/lib/music/range";
import { isTrackId, trackFilePath } from "@/lib/music/track-files";

export const runtime = "nodejs";

const HEADERS = {
  "content-type": "audio/mpeg",
  "accept-ranges": "bytes",
  // The id names the bytes for good (a track is never edited), so browsers may keep it for a year.
  "cache-control": "public, max-age=31536000, immutable",
};

/** A track's MP3, with Range support so the player can seek and loop without refetching. */
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isTrackId(id)) return new Response("Not found", { status: 404 });
  const path = trackFilePath(id);
  const size = await stat(path).then((info) => info.size).catch(() => null);
  if (size === null) return new Response("Not found", { status: 404 });

  const range = parseRange(request.headers.get("range"), size);
  if (range === "unsatisfiable") return new Response(null, { status: 416, headers: { "content-range": `bytes */${size}` } });
  const { start, end } = range ?? { start: 0, end: size - 1 };
  const body = Readable.toWeb(createReadStream(path, { start, end })) as ReadableStream;
  return new Response(body, {
    status: range ? 206 : 200,
    headers: { ...HEADERS, "content-length": String(end - start + 1), ...(range ? { "content-range": `bytes ${start}-${end}/${size}` } : {}) },
  });
}
