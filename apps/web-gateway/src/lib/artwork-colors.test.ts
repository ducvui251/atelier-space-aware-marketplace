import { describe, expect, it } from "vitest";
import { COLOR_PALETTE } from "./artwork-filters";
import { colorsOfImage, dominantColors, nearestColor, normalizeColors } from "./artwork-colors";

const solid = (rgb: [number, number, number], n: number) => Array.from({ length: n }, () => rgb);

describe("nearestColor", () => {
  it("puts pure colours on their own palette name", () => {
    expect(nearestColor([0, 0, 0])).toBe("Black");
    expect(nearestColor([255, 255, 255])).toBe("White");
    expect(nearestColor([200, 30, 40])).toBe("Red");
    expect(nearestColor([40, 120, 210])).toBe("Blue");
    expect(nearestColor([70, 130, 70])).toBe("Green");
    expect(nearestColor([120, 75, 40])).toBe("Brown");
  });
});

describe("dominantColors", () => {
  it("keeps the colours that cover enough of the picture, most common first, at most three", () => {
    expect(dominantColors([...solid([120, 75, 40], 50), ...solid([0, 0, 0], 30), ...solid([216, 195, 160], 15), ...solid([200, 30, 40], 5)])).toEqual(["Brown", "Black"]);
    const many = [...solid([200, 30, 40], 25), ...solid([40, 120, 210], 25), ...solid([70, 130, 70], 25), ...solid([242, 194, 48], 25)];
    expect(dominantColors(many)).toHaveLength(3);
  });

  it("gives a picture with no single large colour its largest one, and an empty picture none", () => {
    const spread = COLOR_PALETTE.flatMap(([, hex]) => solid([1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as [number, number, number], 4));
    expect(dominantColors(spread).length).toBeGreaterThanOrEqual(1);
    expect(dominantColors([])).toEqual([]);
  });

  it("agrees with the script that fills the catalog's existing colours", async () => {
    const script = await import("../../../../scripts/artwork-colors.mjs");
    const pixels = [...solid([120, 75, 40], 40), ...solid([20, 20, 30], 30), ...solid([40, 120, 210], 20), ...solid([230, 220, 200], 10)] as [number, number, number][];
    expect(dominantColors(pixels)).toEqual(script.dominantColors(pixels));
    for (const probe of [[10, 200, 100], [250, 240, 100], [180, 90, 140], [100, 100, 110]] as [number, number, number][]) expect(nearestColor(probe)).toBe(script.nearestColor(probe));
  });
});

describe("normalizeColors", () => {
  it("accepts palette names in any case and gives the canonical spelling, once each", () => {
    expect(normalizeColors("brown, LIGHT BLUE, brown")).toEqual({ colors: ["Brown", "Light blue"], unknown: [] });
  });

  it("reports names that are not in the palette", () => {
    expect(normalizeColors("Brown, reddish, Sand")).toEqual({ colors: ["Brown"], unknown: ["reddish", "Sand"] });
    expect(normalizeColors("  ,, ")).toEqual({ colors: [], unknown: [] });
  });
});

describe("colorsOfImage", () => {
  it("reads the colours of a real image", async () => {
    const sharp = (await import("sharp")).default;
    const red = await sharp({ create: { width: 40, height: 40, channels: 3, background: { r: 200, g: 30, b: 40 } } }).png().toBuffer();
    expect(await colorsOfImage(red)).toEqual(["Red"]);
  });

  it("gives no colours for something that is not an image, instead of failing the upload", async () => {
    expect(await colorsOfImage(new Uint8Array([1, 2, 3]))).toEqual([]);
  });
});
