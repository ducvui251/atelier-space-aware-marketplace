import { describe, expect, it } from "vitest";
import { ExhibitionSceneDocumentSchema } from "./v1.ts";

const base = { version: 1, activeLevelId: "ground", levels: [{ id: "ground", name: "Ground", elevation: 0, floor: { width: 10, depth: 10 } }], walls: [] };
const light = { id: "lamp-1", levelId: "ground", type: "fixture", position: [1, 2.5, -1], rotation: [0.4, 1.2, 0], color: "#fff2df", intensity: 5, distance: 10 };

describe("exhibition lights", () => {
  it("preserves both types in a saved scene", () => {
    const scene = { ...base, lights: [light, { ...light, id: "source-1", type: "source" }] };
    expect(ExhibitionSceneDocumentSchema.parse(JSON.parse(JSON.stringify(scene))).lights).toEqual(scene.lights);
  });
  it("rejects lights on missing levels and invalid properties", () => {
    expect(ExhibitionSceneDocumentSchema.safeParse({ ...base, lights: [{ ...light, levelId: "missing" }] }).success).toBe(false);
    expect(ExhibitionSceneDocumentSchema.safeParse({ ...base, lights: [{ ...light, intensity: -1 }] }).success).toBe(false);
  });
  it("continues to load older point lights without a rotation", () => {
    const { rotation: _rotation, ...legacy } = light;
    expect(ExhibitionSceneDocumentSchema.parse({ ...base, lights: [legacy] }).lights?.[0].rotation).toBeUndefined();
  });
});
