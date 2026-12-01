import { describe, expect, it } from "vitest";
import { EXHIBITION_DECORATION_KINDS, ExhibitionSceneDocumentSchema, MAX_EXHIBITION_DECORATIONS } from "./index";

const base = { version: 1, activeLevelId: "ground", levels: [{ id: "ground", name: "Ground", elevation: 0, floor: { width: 10, depth: 10 } }], walls: [] };
const decoration = { id: "decor-1", levelId: "ground", kind: "angel", position: [1, -2], rotationY: 1.2 };
const accepts = (decorations: unknown[]) => ExhibitionSceneDocumentSchema.safeParse({ ...base, decorations }).success;

describe("exhibition decorations", () => {
  it("fixes the available kinds and the per-scene limit", () => {
    // Saved scenes refer to these ids: add new ones, never rename or remove one.
    expect(EXHIBITION_DECORATION_KINDS).toEqual([
      "angel", "bench", "floor-lamp", "monstera",
      "david-statue", "youth-statue", "venus-statue", "knot-sculpture", "arch-sculpture", "loop-sculpture",
      "slat-bench", "narrow-bench", "curved-bench", "oak-bench", "round-table", "plinth",
      "bare-tree", "tall-fern", "leafy-bush", "planter-bowl", "white-vase", "water-fountain",
      "partition-wall", "double-doors", "glass-door", "wooden-door", "round-window-door", "window-frame", "blue-curtain", "radiator",
    ]);
    expect(MAX_EXHIBITION_DECORATIONS).toBe(32);
  });
  it("preserves one decoration of each kind in a saved scene", () => {
    const scene = { ...base, decorations: EXHIBITION_DECORATION_KINDS.map((kind, index) => ({ ...decoration, id: `decor-${index}`, kind })) };
    expect(ExhibitionSceneDocumentSchema.parse(JSON.parse(JSON.stringify(scene)))).toEqual(scene);
  });
  it("keeps scenes without decorations unchanged", () => {
    expect(ExhibitionSceneDocumentSchema.parse(base)).not.toHaveProperty("decorations");
  });
  it("accepts up to 32 decorations and positions on the workspace edge", () => {
    expect(accepts(Array.from({ length: 32 }, (_, index) => ({ ...decoration, id: `decor-${index}` })))).toBe(true);
    expect(accepts([{ ...decoration, position: [-25, 25] }])).toBe(true);
  });
  it("rejects invalid decorations", () => {
    expect(accepts([{ ...decoration, kind: "sofa" }])).toBe(false);
    expect(accepts([{ ...decoration, position: [26, 0] }])).toBe(false);
    expect(accepts([{ ...decoration, position: [0, -26] }])).toBe(false);
    expect(accepts([{ ...decoration, rotationY: Number.NaN }])).toBe(false);
    expect(accepts([{ ...decoration, rotationY: Number.POSITIVE_INFINITY }])).toBe(false);
    expect(accepts([{ ...decoration, scale: 2 }])).toBe(false);
    expect(accepts(Array.from({ length: 33 }, (_, index) => ({ ...decoration, id: `decor-${index}` })))).toBe(false);
  });
  it("rejects a decoration on a missing level", () => {
    const result = ExhibitionSceneDocumentSchema.safeParse({ ...base, decorations: [{ ...decoration, levelId: "missing" }] });
    expect(result.error?.issues).toMatchObject([{ message: "Decoration must reference a level", path: ["decorations", 0, "levelId"] }]);
  });
});
