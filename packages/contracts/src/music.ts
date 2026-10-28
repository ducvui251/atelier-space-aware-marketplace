import { z } from "zod";

export const MUSIC_LIBRARY_MAX = 30;
export const MUSIC_TITLE_MAX = 80;
export const MUSIC_UPLOAD_MAX_BYTES = 120 * 1024 * 1024;
export const MUSIC_OUTPUT_MAX_BYTES = 15 * 1024 * 1024;

export const MusicTrackSchema = z.object({
  id: z.string().uuid(),
  title: z.string().min(1).max(MUSIC_TITLE_MAX),
  sizeBytes: z.number().int().positive(),
  createdAt: z.string(),
});
export const MusicTracksResponseSchema = z.object({ items: z.array(MusicTrackSchema), total: z.number().int().nonnegative() });

/** Registered by the gateway once the converted file is on disk. */
export const MusicTrackCreateSchema = z.object({
  id: z.string().uuid(),
  title: z.string().trim().min(1).max(MUSIC_TITLE_MAX),
  sizeBytes: z.number().int().positive(),
  createdBy: z.string().min(1),
});

/** The homepage track (also the PUT body); null = no music. */
export const SiteMusicSchema = z.object({ trackId: z.string().uuid().nullable() });

/** What the player asks for: the track to play on this page, if any. */
export const ResolvedMusicSchema = z.object({ track: z.object({ id: z.string().uuid(), title: z.string(), url: z.string() }).nullable() });

export type MusicTrack = z.infer<typeof MusicTrackSchema>;
export type MusicTrackCreate = z.infer<typeof MusicTrackCreateSchema>;
export type SiteMusic = z.infer<typeof SiteMusicSchema>;
export type ResolvedMusic = z.infer<typeof ResolvedMusicSchema>;
