import assert from "node:assert/strict";
import test from "node:test";
import { FitzArtworkImportRequestSchema } from "@atelier/contracts";

const sample = {
  sourceKey: "fitzwilliam:2387", title: "Au Café", medium: "Oil on canvas",
  imageUrl: "/img/met-import/fitz-2387.jpg", widthCm: 54.6, heightCm: 65.7,
  year: 1876, price: 1500, currency: "USD", description: "Circa 1875–1877. Fitzwilliam Museum, accession 2387.",
  artist: { sourceKey: "fitzwilliam:agent-34993", displayName: "Edgar Degas", bio: "French painter and sculptor, 1834–1917.", nationality: "French" },
};

test("curated imports validate identity and purchase data without accepting ownership or inventory overrides", () => {
  const parsed = FitzArtworkImportRequestSchema.parse(sample);
  assert.equal(parsed.shippingMethod, "flat_rate");
  assert.equal(parsed.flatRateAmount, 0);
  assert.equal(parsed.orientation, "portrait");
  for (const [field, value] of [["sourceKey", "met:2387"], ["imageUrl", "/img/met-import/../../secret"], ["price", 0], ["widthCm", -1], ["heightCm", Infinity], ["availability", "available"], ["artistId", "00000000-0000-4000-8000-000000000001"]]) {
    assert.equal(FitzArtworkImportRequestSchema.safeParse({ ...sample, [field]: value }).success, false, field);
  }
  assert.equal(FitzArtworkImportRequestSchema.safeParse({ ...sample, artist: { ...sample.artist, userId: "00000000-0000-4000-8000-000000000001" } }).success, false);
  assert.equal(FitzArtworkImportRequestSchema.safeParse({ ...sample, artist: { ...sample.artist, bio: "" } }).success, false);
});
