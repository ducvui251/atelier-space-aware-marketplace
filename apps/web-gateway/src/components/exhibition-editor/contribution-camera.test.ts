import { expect, it } from "vitest";
import type { ExhibitionSceneDocument } from "@atelier/contracts";
import { contributionCameraPose } from "./contribution-camera";
const scene: ExhibitionSceneDocument = { version: 1, activeLevelId: "ground", levels: [{ id: "ground", name: "Ground", elevation: 0, floor: { width: 10, depth: 10 } }, { id: "upper", name: "Upper", elevation: 3, floor: { width: 10, depth: 10 } }], walls: [] };
it("starts inside the premade gallery rather than at the room-building overview", () => {
  const pose = contributionCameraPose(scene, "gallery-3-fitz-favourites");
  expect(pose.position).toEqual([0, 1.6, 2.5]);
  expect(pose.target).toEqual([0, 1.6, -.5]);
});
it("honors the admin's visitor start and changes floor at eye height", () => {
  const configured = { ...scene, viewerSpawn: { levelId: "upper", position: [2, -1] as [number, number], cameraHeight: 1.7, cameraYaw: Math.PI / 2 } };
  const pose = contributionCameraPose(configured, "white-cube");
  expect(pose.position).toEqual([2, 4.7, -1]);
  expect(pose.target[0]).toBeCloseTo(-1);
  expect(contributionCameraPose(configured, "white-cube", "ground").position).toEqual([0, 1.6, 0]);
});
