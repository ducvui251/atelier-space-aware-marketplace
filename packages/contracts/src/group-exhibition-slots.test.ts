import { expect, it } from "vitest";
import { getGroupExhibitionSlots, groupSlotWallId } from "./group-exhibition-slots";
import type { ExhibitionSceneDocument } from "./index";

const scene: ExhibitionSceneDocument = { version: 1, activeLevelId: "upper", levels: [{ id: "upper", name: "Upper", elevation: 3, floor: { width: 10, depth: 10 } }], walls: [{ id: "wall-1", levelId: "upper", start: [0, 0], end: [6, 0], height: 3, thickness: 0.2 }] };
it("derives stable contribution positions on both sides of custom walls", () => {
  const slots = getGroupExhibitionSlots("white-cube", scene);
  expect(slots).toHaveLength(6);
  expect(slots[0].center).toEqual([1, 1.5, 0.1]);
  expect(slots[1].center).toEqual([1, 1.5, -0.1]);
  expect(slots[0].levelId).toBe("upper");
  expect(groupSlotWallId(slots[0].id)).toBe("wall-1");
  expect(getGroupExhibitionSlots("white-cube", structuredClone(scene))).toEqual(slots);
});
it("keeps positions clear of openings and omits short walls", () => {
  expect(getGroupExhibitionSlots("white-cube", { ...scene, doors: [{ id: "door", wallId: "wall-1", levelId: "upper", type: "double", along: 3 }] })).toHaveLength(4);
  expect(getGroupExhibitionSlots("white-cube", { ...scene, walls: [{ ...scene.walls[0], end: [1, 0] }] })).toHaveLength(0);
});
it("preserves existing premade positions and supports empty drafts", () => {
  expect(getGroupExhibitionSlots("the-picture-gallery")[0].id).toBe("premade-the-picture-gallery-0");
  expect(getGroupExhibitionSlots("white-cube")).toEqual([]);
});
