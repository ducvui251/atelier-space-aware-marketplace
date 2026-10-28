import { randomUUID } from "node:crypto";
import { mkdir, rename, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, extname, join } from "node:path";
import type { NextRequest } from "next/server";
import { MUSIC_LIBRARY_MAX, MUSIC_OUTPUT_MAX_BYTES, MUSIC_TITLE_MAX, MUSIC_UPLOAD_MAX_BYTES } from "@atelier/contracts";
import { createMusicTrack, listMusicTracks } from "@/lib/gateway/clients/admin.client";
import { ServiceClientError } from "@/lib/gateway/http-client";
import { sniffAudio } from "@/lib/music/audio-sniff";
import { convertToMp3, withConversionLock } from "@/lib/music/ffmpeg";
import { MUSIC_DIR, trackFilePath } from "@/lib/music/track-files";
import { getAuthUser, requireRole } from "@/lib/server/auth";
import { errorResponse, json } from "@/lib/server/respond";
import { serviceErrorResponse } from "@/lib/server/service-error";

export const runtime = "nodejs";

/**
 * Admin uploads an audio file (FLAC, WAV, OGG or MP3); it is converted to a small MP3, stored as <id>.mp3 in the music
 * volume and registered in the library. What the file is comes from its first bytes, never from its name.
 */
export async function POST(request: NextRequest) {
  const user = await getAuthUser(request);
  const roleError = requireRole(user, ["admin"]);
  if (roleError || !user) return errorResponse(roleError ?? "Unauthorized", user ? 403 : 401);

  const form = await request.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof File)) return errorResponse("A 'file' field is required", 400);
  if (file.size === 0 || file.size > MUSIC_UPLOAD_MAX_BYTES) return errorResponse("The audio file must be between 1 byte and 120 MB", 400);
  if (!sniffAudio(new Uint8Array(await file.slice(0, 16).arrayBuffer()))) return errorResponse("That file is not a FLAC, WAV, OGG or MP3 audio file", 400);

  const given = form?.get("title");
  const title = (typeof given === "string" && given.trim() ? given.trim() : basename(file.name, extname(file.name)).trim()) || "Untitled track";
  if (title.length > MUSIC_TITLE_MAX) return errorResponse(`The title must be ${MUSIC_TITLE_MAX} characters or fewer`, 400);

  try {
    if ((await listMusicTracks()).total >= MUSIC_LIBRARY_MAX) return errorResponse("The music library is full. Delete a track first.", 409);
  } catch (error) {
    return serviceErrorResponse(error);
  }

  const id = randomUUID();
  const upload = join(tmpdir(), `music-${id}.upload`);
  const converted = join(MUSIC_DIR(), `${id}.tmp.mp3`);
  const finalPath = trackFilePath(id);
  try {
    await mkdir(MUSIC_DIR(), { recursive: true });
    await writeFile(upload, new Uint8Array(await file.arrayBuffer()));
    await withConversionLock(() => convertToMp3(upload, converted));
    const { size } = await stat(converted);
    if (size === 0 || size > MUSIC_OUTPUT_MAX_BYTES) throw new Error("Converted file has an unusable size");
    await rename(converted, finalPath);
    return json(await createMusicTrack({ id, title, sizeBytes: size, createdBy: user.id }), 201);
  } catch (error) {
    await rm(finalPath, { force: true });
    if (error instanceof ServiceClientError) return serviceErrorResponse(error);
    return errorResponse("Could not convert that audio. Try another file, or one under 10 minutes.", 400);
  } finally {
    await rm(upload, { force: true });
    await rm(converted, { force: true });
  }
}
