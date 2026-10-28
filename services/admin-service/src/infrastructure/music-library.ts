import { MUSIC_LIBRARY_MAX, type MusicTrack, type MusicTrackCreate, type SiteMusic } from "@atelier/contracts";
import { query } from "@atelier/persistence";

type Db = <T extends Record<string, unknown>>(text: string, values?: readonly unknown[]) => Promise<T[]>;
type TrackRow = { id: string; title: string; size_bytes: number; created_at: string };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const toTrack = (row: TrackRow): MusicTrack => ({ id: row.id, title: row.title, sizeBytes: Number(row.size_bytes), createdAt: new Date(row.created_at).toISOString() });

/** Newest first. */
export async function listTracks(db: Db = query as Db): Promise<MusicTrack[]> {
  const rows = await db<TrackRow>(`select id::text, title, size_bytes, created_at::text from admin.music_tracks order by created_at desc`);
  return rows.map(toTrack);
}

/** "full" once the library holds MUSIC_LIBRARY_MAX tracks. */
export async function createTrack(input: MusicTrackCreate, db: Db = query as Db): Promise<MusicTrack | "full"> {
  const [{ n }] = await db<{ n: number }>(`select count(*)::int as n from admin.music_tracks`);
  if (n >= MUSIC_LIBRARY_MAX) return "full";
  const [row] = await db<TrackRow>(
    `insert into admin.music_tracks (id, title, size_bytes, created_by) values ($1::uuid, $2, $3, $4) returning id::text, title, size_bytes, created_at::text`,
    [input.id, input.title, input.sizeBytes, input.createdBy],
  );
  return toTrack(row);
}

/** True when a track was removed; it also stops being the homepage track. Anything that is not an id is "not there". */
export async function deleteTrack(id: string, db: Db = query as Db): Promise<boolean> {
  if (!UUID.test(id)) return false;
  const removed = await db(`delete from admin.music_tracks where id = $1::uuid returning id`, [id]);
  if (removed.length === 0) return false;
  await db(`update admin.site_settings set home_music_track_id = null where home_music_track_id = $1::uuid`, [id]);
  return true;
}

export async function getHomeMusic(db: Db = query as Db): Promise<SiteMusic> {
  const rows = await db<{ home_music_track_id: string | null }>(`select home_music_track_id::text from admin.site_settings where id = 1`);
  return { trackId: rows[0]?.home_music_track_id ?? null };
}

/** "unknown" (and no change) when the id is not in the library. */
export async function setHomeMusic(trackId: string | null, db: Db = query as Db): Promise<SiteMusic | "unknown"> {
  if (trackId === null) {
    await db(`update admin.site_settings set home_music_track_id = null, updated_at = now() where id = 1`);
    return { trackId: null };
  }
  if (!UUID.test(trackId) || (await db(`select 1 from admin.music_tracks where id = $1::uuid`, [trackId])).length === 0) return "unknown";
  await db(`update admin.site_settings set home_music_track_id = $1::uuid, updated_at = now() where id = 1`, [trackId]);
  return { trackId };
}
