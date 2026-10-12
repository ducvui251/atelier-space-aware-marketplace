import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { createServer } from "node:http";
import { ArtworkCreateRequestSchema, type Artwork } from "../../packages/contracts/src/index.ts";

const items: Artwork[] = Array.from({ length: 240 }, (_, offset) => {
  const index = offset + 1;
  return {
    ...ArtworkCreateRequestSchema.parse({
      artistId: "50000000-0000-4000-8000-000000000000",
      title: `Scale artwork ${String(index).padStart(4, "0")}`,
      medium: "Oil on canvas", imageUrl: "https://example.invalid/scale-fixture.jpg",
      price: 100 + index, currency: "USD", widthCm: 60, heightCm: 80,
      year: 2025, style: ["abstract"], dominantColors: ["blue"],
      orientation: "portrait", editionType: "original", shippingMethod: "calculated",
    }),
    id: `50000000-0000-4000-8000-${String(index).padStart(12, "0")}`,
    artist: "Scale fixture artist", availability: "available", verificationStatus: "verified",
    createdAt: "2025-01-01T00:00:00.000Z", updatedAt: "2025-01-01T00:00:00.000Z",
  };
});
assert.equal(new Set(items.map((item) => item.id)).size, 240);
assert(items.every((item) => item.verificationStatus === "verified" && item.availability === "available"));
const fixture = { count: items.length, ids: items.map((item) => item.id), sha256: createHash("sha256").update(JSON.stringify(items)).digest("hex") };
const token = process.env.ATELIER_INTERNAL_SERVICE_TOKEN;
assert(token, "Fixture requires its isolated internal token");

createServer((request, response) => {
  const path = new URL(request.url ?? "/", "http://source-fixture").pathname;
  const send = (status: number, body: unknown) => {
    response.writeHead(status, { "content-type": "application/json" });
    response.end(JSON.stringify(body));
  };
  if (request.method !== "GET") return send(405, { error: "Read-only fixture" });
  if (path === "/health") return send(200, { status: "ok" });
  if (request.headers["x-service-token"] !== token) return send(401, { error: "Unauthorized" });
  if (path === "/fixture") return send(200, fixture);
  if (path === "/v1/artist-artwork/pricing/active") return send(200, { sale: null });
  if (path === "/v1/artist-artwork/artworks") return send(200, { items, total: items.length });
  const item = items.find((artwork) => path === `/v1/artist-artwork/artworks/${artwork.id}`);
  return item ? send(200, item) : send(404, { error: "Not found" });
}).listen(4103);
