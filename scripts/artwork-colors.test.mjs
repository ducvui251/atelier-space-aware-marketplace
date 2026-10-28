import test from "node:test";
import assert from "node:assert/strict";
import { LEGACY, PALETTE, dominantColors, mapLegacy, nearestColor } from "./artwork-colors.mjs";

const solid = (rgb, n) => Array.from({ length: n }, () => rgb);

test("pure colours land on their own palette name", () => {
  assert.equal(nearestColor([0, 0, 0]), "Black");
  assert.equal(nearestColor([255, 255, 255]), "White");
  assert.equal(nearestColor([200, 30, 40]), "Red");
  assert.equal(nearestColor([40, 120, 210]), "Blue");
  assert.equal(nearestColor([70, 130, 70]), "Green");
  assert.equal(nearestColor([120, 75, 40]), "Brown");
});

test("a picture keeps the colours that cover enough of it, most common first, at most three", () => {
  const pixels = [...solid([120, 75, 40], 50), ...solid([0, 0, 0], 30), ...solid([216, 195, 160], 15), ...solid([200, 30, 40], 5)];
  assert.deepEqual(dominantColors(pixels), ["Brown", "Black"]);
  const many = [...solid([200, 30, 40], 25), ...solid([40, 120, 210], 25), ...solid([70, 130, 70], 25), ...solid([242, 194, 48], 25)];
  assert.equal(dominantColors(many).length, 3);
});

test("a picture with no single large colour still gets its largest one", () => {
  const spread = PALETTE.flatMap(([, h]) => solid([1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)), 4));
  assert.equal(dominantColors(spread).length >= 1, true);
});

test("every old catalog colour name maps onto a palette name", () => {
  const names = new Set(PALETTE.map(([name]) => name));
  for (const [old, mapped] of Object.entries(LEGACY)) assert.equal(names.has(mapped), true, `${old} -> ${mapped}`);
});

test("old names become palette names, in any letter case, each once; names that cannot be mapped are reported and dropped", () => {
  assert.deepEqual(mapLegacy(["Ivory", "Cream", "sand", "Weird"]), { colors: ["Beige"], unmapped: ["Weird"] });
  assert.deepEqual(mapLegacy(["Brown", "Black"]), { colors: ["Brown", "Black"], unmapped: [] });
  assert.deepEqual(mapLegacy(["Weird"]), { colors: [], unmapped: ["Weird"] });
  assert.deepEqual(mapLegacy([]), { colors: [], unmapped: [] });
});
