import { expect, it } from "vitest";
import { resolveContributionWallPlacement } from "./contribution-wall-placement";
import { groupSlotWallId } from "./group-exhibition-slots";
import type { ExhibitionSceneDocument } from "./index";
const scene: ExhibitionSceneDocument = { version: 1, activeLevelId: "ground", levels: [{ id: "ground", name: "Ground", elevation: 0, floor: { width: 10, depth: 10 } }], walls: [{ id: "wall", levelId: "ground", start: [0, 0], end: [6, 0], height: 3, thickness: .2 }] };
const input = { wallId: "wall", along: 2.5, height: 1.7, side: "front" as const };
it("derives free wall transforms server-side and preserves wall identity", () => {
  const placement = resolveContributionWallPlacement(scene, input, { widthCm: 100, heightCm: 80 });
  expect(placement.positionX).toBe(2.5);
  expect(placement.positionY).toBe(1.7);
  expect(placement.positionZ).toBeCloseTo(.12);
  expect(groupSlotWallId(placement.id)).toBe("wall");
});
it("rejects off-wall and opening placements and limits artwork size", () => {
  const artwork = { widthCm: 200, heightCm: 100 };
  expect(resolveContributionWallPlacement(scene, input, artwork).scale).toBe(.6);
  for (const invalid of [{ ...input, wallId: "missing" }, { ...input, along: 0 }, { ...input, height: 4 }, { ...input, along: NaN }]) expect(() => resolveContributionWallPlacement(scene, invalid, artwork)).toThrow();
  expect(() => resolveContributionWallPlacement({ ...scene, doors: [{ id: "door", levelId: "ground", wallId: "wall", type: "double", along: 2.5 }] }, input, artwork)).toThrow(/doors/);
});
