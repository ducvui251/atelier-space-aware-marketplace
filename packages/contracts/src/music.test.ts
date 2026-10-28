import { describe, expect, it } from "vitest";
import { MUSIC_LIBRARY_MAX, MUSIC_OUTPUT_MAX_BYTES, MUSIC_TITLE_MAX, MUSIC_UPLOAD_MAX_BYTES, MusicTrackCreateSchema, ResolvedMusicSchema, SiteMusicSchema } from "./music.ts";
import { UpdateExhibitionBuilderRequestSchema } from "./v1.ts";

const id = "00000000-0000-4000-8000-000000000001";
const valid = { id, title: "Nocturne", sizeBytes: 7_000_000, createdBy: "admin-1" };

describe("music limits", () => {
  it("are the spec values", () => {
    expect([MUSIC_LIBRARY_MAX, MUSIC_TITLE_MAX, MUSIC_UPLOAD_MAX_BYTES, MUSIC_OUTPUT_MAX_BYTES]).toEqual([30, 80, 120 * 1024 * 1024, 15 * 1024 * 1024]);
  });
});

describe("MusicTrackCreateSchema", () => {
  it("accepts a valid track and trims the title", () => {
    expect(MusicTrackCreateSchema.parse({ ...valid, title: "  Nocturne  " }).title).toBe("Nocturne");
  });

  it("rejects an empty or 81-character title, a bad id and a zero size", () => {
    for (const bad of [{ title: "" }, { title: "a".repeat(81) }, { id: "nope" }, { sizeBytes: 0 }]) {
      expect(MusicTrackCreateSchema.safeParse({ ...valid, ...bad }).success).toBe(false);
    }
  });
});

describe("SiteMusicSchema", () => {
  it("takes a track id or null", () => {
    expect(SiteMusicSchema.safeParse({ trackId: null }).success).toBe(true);
    expect(SiteMusicSchema.safeParse({ trackId: id }).success).toBe(true);
    expect(SiteMusicSchema.safeParse({ trackId: "abc" }).success).toBe(false);
  });
});

describe("ResolvedMusicSchema", () => {
  it("allows no track", () => {
    expect(ResolvedMusicSchema.safeParse({ track: null }).success).toBe(true);
    expect(ResolvedMusicSchema.safeParse({ track: { id, title: "x", url: "/api/media/music/" + id } }).success).toBe(true);
  });
});

describe("exhibition musicTrackId", () => {
  it("can be set or cleared through the builder update, and an empty update still fails", () => {
    expect(UpdateExhibitionBuilderRequestSchema.parse({ musicTrackId: null })).toEqual({ musicTrackId: null });
    expect(UpdateExhibitionBuilderRequestSchema.parse({ musicTrackId: id })).toEqual({ musicTrackId: id });
    expect(UpdateExhibitionBuilderRequestSchema.safeParse({}).success).toBe(false);
    expect(UpdateExhibitionBuilderRequestSchema.safeParse({ musicTrackId: "x" }).success).toBe(false);
  });
});
