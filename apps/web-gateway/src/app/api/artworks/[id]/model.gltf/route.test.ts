import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const { findArtwork } = vi.hoisted(() => ({ findArtwork: vi.fn() }));
vi.mock("@/lib/gateway/clients/artwork.client", () => ({ findArtwork }));
import { GET } from "./route";

const artwork = {
  id: "a1",
  title: "Evi study 1",
  widthCm: 60,
  heightCm: 80,
  imageUrl: "/img/art-01.jpg",
  verificationStatus: "verified",
};

const call = (headers: Record<string, string> = {}) =>
  GET(new NextRequest("http://localhost:3000/api/artworks/a1/model.gltf", { headers }), { params: Promise.resolve({ id: "a1" }) });

beforeEach(() => {
  vi.resetAllMocks();
  findArtwork.mockResolvedValue(artwork);
});

describe("GET /api/artworks/[id]/model.gltf", () => {
  it("answers 404 when the artwork does not exist", async () => {
    findArtwork.mockResolvedValue(null);
    const response = await call();
    expect(response.status).toBe(404);
    expect(await response.text()).toBe("Artwork not found");
    expect(findArtwork).toHaveBeenCalledWith("a1");
  });

  it.each(["pending", "rejected", "draft", undefined])("answers 404 for an artwork that is not verified (%s), the same as not found", async (status) => {
    findArtwork.mockResolvedValue({ ...artwork, verificationStatus: status });
    const response = await call();
    expect(response.status).toBe(404);
    expect(await response.text()).toBe("Artwork not found");
    expect(response.headers.get("content-type")).not.toBe("model/gltf+json");
  });

  it("serves a verified artwork as model/gltf+json with Cache-Control: no-store", async () => {
    const response = await call({ host: "192.168.0.104:3000" });
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("model/gltf+json");
    expect(response.headers.get("cache-control")).toBe("no-store");
    const gltf = await response.json();
    expect(gltf.asset.version).toBe("2.0");
    expect(gltf.nodes[0].name).toBe("Evi study 1");
    // Real size: 60 x 80 cm -> 0.6 x 0.8 m.
    expect(gltf.accessors[4].max[0] - gltf.accessors[4].min[0]).toBeCloseTo(0.6, 10);
    expect(gltf.accessors[4].max[1] - gltf.accessors[4].min[1]).toBeCloseTo(0.8, 10);
  });

  it("resolves a root-relative image against the incoming Host header, defaulting to http", async () => {
    const gltf = await (await call({ host: "192.168.0.104:3000" })).json();
    expect(gltf.images[0].uri).toBe("http://192.168.0.104:3000/img/art-01.jpg");
  });

  it("uses X-Forwarded-Proto for the scheme (tunnel / reverse proxy)", async () => {
    const gltf = await (await call({ host: "atelier.example.test", "x-forwarded-proto": "https" })).json();
    expect(gltf.images[0].uri).toBe("https://atelier.example.test/img/art-01.jpg");
  });

  it("keeps an absolute image URL as it is, whatever the Host", async () => {
    findArtwork.mockResolvedValue({ ...artwork, imageUrl: "https://cdn.example.test/a.jpg" });
    const gltf = await (await call({ host: "192.168.0.104:3000", "x-forwarded-proto": "https" })).json();
    expect(gltf.images[0].uri).toBe("https://cdn.example.test/a.jpg");
  });
});
