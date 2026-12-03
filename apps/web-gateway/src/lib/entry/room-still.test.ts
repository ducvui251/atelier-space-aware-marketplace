import { expect, it } from "vitest";
import { GALLERY_STILL, entryViewUrl, roomStillFromThumbnail, roomStillUrl } from "./room-still";

it("the door's view is named after the exhibition; a walk-in to one artwork has none", () => {
  expect(entryViewUrl("/exhibitions/round-gallery?enter=1")).toBe("/stage/entry/round-gallery.webp");
  expect(entryViewUrl("/exhibitions/round-gallery")).toBe("/stage/entry/round-gallery.webp");
  expect(entryViewUrl("/exhibitions/round-gallery?artwork=a1")).toBeNull();
});

it("a room with a render uses it; one without falls back to the gallery photo", () => {
  expect(roomStillUrl("art-gallery.png")).toBe("/pre-made-models/art-gallery.png");
  expect(roomStillUrl(undefined)).toBe(GALLERY_STILL);
  expect(roomStillUrl("")).toBe(GALLERY_STILL);
});

it("from a thumbnail URL: a room render is kept, an uploaded or artwork picture is not (it would be blown up to pixels)", () => {
  expect(roomStillFromThumbnail("/pre-made-models/art-gallery.png")).toBe("/pre-made-models/art-gallery.png");
  expect(roomStillFromThumbnail("/img/met-import/x.jpg")).toBe(GALLERY_STILL);
  expect(roomStillFromThumbnail("https://images.example/a.jpg")).toBe(GALLERY_STILL);
  expect(roomStillFromThumbnail(undefined)).toBe(GALLERY_STILL);
});
