import assert from "node:assert/strict";
import test from "node:test";
import { ArtworkCreateRequestSchema, ArtworkUpdateRequestSchema } from "@atelier/contracts";
import { getArtistArtworks, setArtworkAvailability } from "../src/application/artist-artwork.ts";

test("artwork writes reject invalid dimensions and prices", () => {
  const valid = { artistId: "00000000-0000-4000-8000-000000000001", title: "Work", medium: "Oil", imageUrl: "https://example.org/work.jpg", widthCm: 20, heightCm: 30, price: 10 };
  assert.equal(ArtworkCreateRequestSchema.safeParse(valid).success, true);
  for (const field of ["widthCm", "heightCm", "price"]) {
    for (const value of [0, -1, Infinity]) {
      assert.equal(ArtworkCreateRequestSchema.safeParse({ ...valid, [field]: value }).success, false);
      assert.equal(ArtworkUpdateRequestSchema.safeParse({ [field]: value }).success, false);
    }
  }
});
test("artist filtering and availability updates preserve catalog identity", () => {
  const works = [{ id: "a", artistId: "one", availability: "available" }, { id: "b", artistId: "two" }];
  assert.deepEqual(getArtistArtworks(works, "one"), [works[0]]);
  assert.deepEqual(setArtworkAvailability(works[0], "sold"), { ...works[0], availability: "sold" });
  assert.equal(works[0].availability, "available");
});
