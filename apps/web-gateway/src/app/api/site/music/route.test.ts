import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const getHomeMusic = vi.fn();
const listMusicTracks = vi.fn();
const findExhibitionBySlug = vi.fn();
vi.mock("@/lib/gateway/clients/admin.client", () => ({ getHomeMusic: () => getHomeMusic(), listMusicTracks: () => listMusicTracks() }));
vi.mock("@/lib/gateway/clients/exhibition.client", () => ({ findExhibitionBySlug: (slug: string) => findExhibitionBySlug(slug) }));

import { GET } from "./route";

const A = "00000000-0000-4000-8000-00000000000a";
const B = "00000000-0000-4000-8000-00000000000b";
const tracks = [{ id: A, title: "Air" }, { id: B, title: "Nocturne" }];
const call = (query = "") => GET(new NextRequest(`http://localhost/api/site/music${query}`));

beforeEach(() => {
  vi.clearAllMocks();
  getHomeMusic.mockResolvedValue({ trackId: A });
  listMusicTracks.mockResolvedValue({ items: tracks, total: 2 });
  findExhibitionBySlug.mockResolvedValue(null);
});

describe("GET /api/site/music", () => {
  it("answers the homepage track with a URL to play it from, and is never cached", async () => {
    const res = await call();
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(await res.json()).toEqual({ track: { id: A, title: "Air", url: `/api/media/music/${A}` } });
    expect(findExhibitionBySlug).not.toHaveBeenCalled();
  });

  it("answers the exhibition's own track when it has one", async () => {
    findExhibitionBySlug.mockResolvedValue({ musicTrackId: B });
    expect((await (await call("?exhibition=spring")).json()).track.id).toBe(B);
  });

  it("falls back to the homepage track when the exhibition has none, is unknown, or its track was deleted", async () => {
    findExhibitionBySlug.mockResolvedValue({});
    expect((await (await call("?exhibition=spring")).json()).track.id).toBe(A);
    findExhibitionBySlug.mockResolvedValue(null);
    expect((await (await call("?exhibition=nope")).json()).track.id).toBe(A);
    findExhibitionBySlug.mockResolvedValue({ musicTrackId: "00000000-0000-4000-8000-0000000000ff" });
    expect((await (await call("?exhibition=gone")).json()).track.id).toBe(A);
  });

  it("answers no track, never an error, when a service is down or there is no music", async () => {
    getHomeMusic.mockRejectedValue(new Error("down"));
    const down = await call();
    expect(down.status).toBe(200);
    expect(await down.json()).toEqual({ track: null });
    getHomeMusic.mockResolvedValue({ trackId: null });
    listMusicTracks.mockResolvedValue({ items: [], total: 0 });
    expect(await (await call()).json()).toEqual({ track: null });
  });

  it("still plays the homepage track when only the exhibition lookup fails", async () => {
    findExhibitionBySlug.mockRejectedValue(new Error("room-preview down"));
    expect((await (await call("?exhibition=spring")).json()).track.id).toBe(A);
  });
});
