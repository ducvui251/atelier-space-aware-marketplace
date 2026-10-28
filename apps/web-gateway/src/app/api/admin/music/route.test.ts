import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const getAuthUser = vi.fn();
const listMusicTracks = vi.fn();
const createMusicTrack = vi.fn();
vi.mock("@/lib/server/auth", async () => ({
  getAuthUser: (...args: unknown[]) => getAuthUser(...args),
  requireRole: (user: { role: string } | null, roles: string[]) => (!user ? "Unauthorized" : roles.includes(user.role) ? null : "Forbidden"),
}));
vi.mock("@/lib/gateway/clients/admin.client", () => ({
  listMusicTracks: () => listMusicTracks(),
  createMusicTrack: (input: unknown) => createMusicTrack(input),
}));

const files = new Map<string, number>();
const fsCalls = { rename: vi.fn(), rm: vi.fn(), writeFile: vi.fn() };
vi.mock("node:fs/promises", () => ({
  mkdir: async () => undefined,
  writeFile: (...args: unknown[]) => fsCalls.writeFile(...args),
  stat: async (path: string) => ({ size: files.get(path) ?? 0 }),
  rename: (...args: unknown[]) => fsCalls.rename(...args),
  rm: (...args: unknown[]) => fsCalls.rm(...args),
}));
const convert = vi.fn();
vi.mock("@/lib/music/ffmpeg", () => ({
  convertToMp3: (...args: unknown[]) => convert(...args),
  withConversionLock: (job: () => Promise<unknown>) => job(),
}));

import { POST } from "./route";

const admin = { id: "admin-1", role: "admin" };
const flac = () => new Uint8Array([0x66, 0x4c, 0x61, 0x43, 0, 0, 0, 0, 0, 0, 0, 0]);

function upload(bytes: Uint8Array, name = "air.flac", title?: string) {
  const form = new FormData();
  form.set("file", new File([bytes as BlobPart], name, { type: "audio/flac" }));
  if (title !== undefined) form.set("title", title);
  return new NextRequest("http://localhost/api/admin/music", { method: "POST", body: form });
}

beforeEach(() => {
  vi.clearAllMocks();
  files.clear();
  getAuthUser.mockResolvedValue(admin);
  listMusicTracks.mockResolvedValue({ items: [], total: 0 });
  convert.mockImplementation(async (_in: string, out: string) => { files.set(out, 7_000_000); });
  createMusicTrack.mockImplementation(async (input: { id: string; title: string; sizeBytes: number }) => ({ ...input, createdAt: "2026-10-28T00:00:00Z" }));
});

describe("POST /api/admin/music", () => {
  it("is for admins only", async () => {
    getAuthUser.mockResolvedValue(null);
    expect((await POST(upload(flac()))).status).toBe(401);
    getAuthUser.mockResolvedValue({ id: "a", role: "artist" });
    expect((await POST(upload(flac()))).status).toBe(403);
    expect(convert).not.toHaveBeenCalled();
  });

  it("refuses a file that is not audio even when it is called .flac, and converts nothing", async () => {
    const res = await POST(upload(new TextEncoder().encode("this is just text, not audio"), "fake.flac"));
    expect(res.status).toBe(400);
    expect(convert).not.toHaveBeenCalled();
    expect(createMusicTrack).not.toHaveBeenCalled();
  });

  it("refuses an empty file", async () => {
    expect((await POST(upload(new Uint8Array()))).status).toBe(400);
  });

  it("refuses a title longer than 80 characters", async () => {
    expect((await POST(upload(flac(), "air.flac", "x".repeat(81)))).status).toBe(400);
  });

  it("answers 409 when the library already holds 30 tracks", async () => {
    listMusicTracks.mockResolvedValue({ items: [], total: 30 });
    expect((await POST(upload(flac()))).status).toBe(409);
    expect(convert).not.toHaveBeenCalled();
  });

  it("converts, stores and registers the track under its file name when no title is given", async () => {
    const res = await POST(upload(flac(), "Bach Air (Menuhin).flac"));
    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body.title).toBe("Bach Air (Menuhin)");
    expect(body.sizeBytes).toBe(7_000_000);
    expect(createMusicTrack).toHaveBeenCalledWith(expect.objectContaining({ sizeBytes: 7_000_000, createdBy: "admin-1" }));
    expect(fsCalls.rename).toHaveBeenCalledTimes(1);
  });

  it("answers 400 and leaves no file behind when the conversion fails", async () => {
    convert.mockRejectedValue(new Error("ffmpeg exited with 1"));
    const res = await POST(upload(flac()));
    expect(res.status).toBe(400);
    expect(createMusicTrack).not.toHaveBeenCalled();
    expect(fsCalls.rm).toHaveBeenCalled();
    expect(fsCalls.rename).not.toHaveBeenCalled();
  });

  it("refuses a converted file over 15 MB", async () => {
    convert.mockImplementation(async (_in: string, out: string) => { files.set(out, 16 * 1024 * 1024); });
    expect((await POST(upload(flac()))).status).toBe(400);
    expect(createMusicTrack).not.toHaveBeenCalled();
    expect(fsCalls.rename).not.toHaveBeenCalled();
  });
});
