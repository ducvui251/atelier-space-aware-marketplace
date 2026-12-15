import { describe, expect, it } from "vitest";
import { ExhibitionSceneDocumentSchema } from "./v1.ts";

const base = { version: 1, activeLevelId: "ground", levels: [{ id: "ground", name: "Ground", elevation: 0, floor: { width: 10, depth: 10 } }], walls: [] };
const light = { id: "lamp-1", levelId: "ground", type: "source", position: [1, 2.5, -1], color: "#fff2df", intensity: 5, distance: 10 };

describe("exhibition lights", () => {
  it("preserves spotlight direction in a saved scene", () => {
    const scene = { ...base, lights: [{ ...light, direction: [0, -0.45, -0.8] }] };
    expect(ExhibitionSceneDocumentSchema.parse(JSON.parse(JSON.stringify(scene))).lights).toEqual(scene.lights);
  });
  it("loads older fixtures as light sources", () => {
    const legacy = { ...light, type: "fixture", rotation: [0.4, 1.2, 0] };
    expect(ExhibitionSceneDocumentSchema.parse({ ...base, lights: [legacy] }).lights).toEqual([light]);
  });
  it("rejects lights on missing levels and invalid properties", () => {
    expect(ExhibitionSceneDocumentSchema.safeParse({ ...base, lights: [{ ...light, levelId: "missing" }] }).success).toBe(false);
    expect(ExhibitionSceneDocumentSchema.safeParse({ ...base, lights: [{ ...light, intensity: -1 }] }).success).toBe(false);
  });
});
