import { describe, expect, it } from "vitest";
import sharp from "sharp";
import { dHashOfGrid, hammingDistance, phashOfImage } from "./phash";

/** A picture with structure (diagonal gradient plus a block), so its hash is not trivially all zeros. */
async function picture(width: number, height: number, format: "png" | "jpeg" = "png", quality = 90) {
  const data = Buffer.alloc(width * height * 3);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const o = (y * width + x) * 3;
    const block = x > width * 0.55 && y < height * 0.4 ? 230 : 0;
    const value = Math.min(255, Math.round(((x / width) * 160 + (y / height) * 60) + block));
    data[o] = value; data[o + 1] = (value * 7) % 256; data[o + 2] = 255 - value;
  }
  const image = sharp(data, { raw: { width, height, channels: 3 } });
  return format === "png" ? image.png().toBuffer() : image.jpeg({ quality }).toBuffer();
}

describe("dHashOfGrid and hammingDistance", () => {
  it("encodes 'brighter than the right-hand neighbour' as bits", () => {
    const flat = new Array(72).fill(10);
    expect(dHashOfGrid(flat)).toBe("0");
    const descending = Array.from({ length: 72 }, (_, i) => 100 - (i % 9));
    expect(dHashOfGrid(descending)).toBe("-1"); // all 64 bits set, as a signed 64-bit integer
  });
  it("counts differing bits, treating the signed form as 64 bits", () => {
    expect(hammingDistance("0", "0")).toBe(0);
    expect(hammingDistance("0", "-1")).toBe(64);
    expect(hammingDistance("5", "4")).toBe(1);
  });
});

describe("phashOfImage", () => {
  it("is stable across a resize and a JPEG re-save, which is what a screenshot does", async () => {
    const original = await phashOfImage(await picture(800, 600));
    const resized = await phashOfImage(await picture(400, 300));
    const resaved = await phashOfImage(await picture(800, 600, "jpeg", 55));
    expect(original).not.toBeNull();
    expect(hammingDistance(original!, resized!)).toBeLessThanOrEqual(6);
    expect(hammingDistance(original!, resaved!)).toBeLessThanOrEqual(6);
  });
  it("tells different pictures apart", async () => {
    const a = await phashOfImage(await picture(800, 600));
    const flipped = await phashOfImage(await sharp(await picture(800, 600)).flop().png().toBuffer());
    expect(hammingDistance(a!, flipped!)).toBeGreaterThan(10);
  });
  it("gives null for something that is not an image", async () => {
    expect(await phashOfImage(new Uint8Array([1, 2, 3]))).toBeNull();
  });
});
