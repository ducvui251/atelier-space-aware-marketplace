import { expect, it } from "vitest";
import { GALLERY_STILL, roomStillFromThumbnail, roomStillUrl } from "./room-still";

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
