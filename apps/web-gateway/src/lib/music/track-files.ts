import { join } from "node:path";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export const MUSIC_DIR = () => process.env.MUSIC_DIR ?? "/app/data/music";

export const isTrackId = (value: string) => UUID.test(value);

/** Where a track's MP3 lives. Only ever built from an id, never from a name the user sent. */
export function trackFilePath(id: string, dir: string = MUSIC_DIR()): string {
  if (!isTrackId(id)) throw new Error("Not a track id");
  return join(dir, `${id}.mp3`);
}
