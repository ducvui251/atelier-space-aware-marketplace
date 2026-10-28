import { describe, expect, it } from "vitest";
import { isTrackId, trackFilePath } from "./track-files";

const id = "3f2b8c1e-5d4a-4e6b-9a7c-1b2d3e4f5a6b";

describe("track ids and paths", () => {
  it("accepts a UUID and nothing else", () => {
    expect(isTrackId(id)).toBe(true);
    for (const bad of ["", "../../etc/passwd", `${id}/../x`, `${id}.mp3`, "abc", id + "x"]) expect(isTrackId(bad)).toBe(false);
  });

  it("puts a track at <dir>/<id>.mp3 and refuses to build a path from anything but an id", () => {
    expect(trackFilePath(id, "/data/music").replace(/\\/g, "/")).toBe(`/data/music/${id}.mp3`);
    expect(() => trackFilePath("../../etc/passwd", "/data/music")).toThrow();
  });
});
