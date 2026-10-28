import { describe, expect, it } from "vitest";
import { chooseTrack } from "./choose-track";

const tracks = [{ id: "a", title: "Air" }, { id: "b", title: "Nocturne" }];

describe("chooseTrack", () => {
  it("prefers the exhibition track", () => {
    expect(chooseTrack({ homeTrackId: "a", exhibitionTrackId: "b", tracks })).toEqual({ id: "b", title: "Nocturne" });
  });

  it("falls back to the homepage track when the exhibition has none or its track was deleted", () => {
    expect(chooseTrack({ homeTrackId: "a", exhibitionTrackId: undefined, tracks })).toEqual({ id: "a", title: "Air" });
    expect(chooseTrack({ homeTrackId: "a", exhibitionTrackId: "gone", tracks })).toEqual({ id: "a", title: "Air" });
  });

  it("is silent when nothing valid is chosen", () => {
    expect(chooseTrack({ homeTrackId: "gone", exhibitionTrackId: "gone", tracks })).toBeNull();
    expect(chooseTrack({ homeTrackId: null, tracks })).toBeNull();
    expect(chooseTrack({ homeTrackId: "a", tracks: [] })).toBeNull();
  });
});
