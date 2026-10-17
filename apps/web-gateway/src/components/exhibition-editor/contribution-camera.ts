import type { ExhibitionSceneDocument } from "@atelier/contracts";
import { getExhibitionViewerSpawn } from "../exhibitions/exhibition-room-options";
import type { EditorCameraPose } from "./editor-state";

export function contributionCameraPose(scene: ExhibitionSceneDocument, templateId: string, levelId?: string): EditorCameraPose {
  const spawn = getExhibitionViewerSpawn(scene, templateId);
  const level = scene.levels.find(level => level.id === (levelId ?? spawn?.levelId)) ?? scene.levels[0];
  const useSpawn = spawn?.levelId === level.id;
  const [x, z] = useSpawn ? spawn.position : [0, 0];
  const y = level.elevation + (useSpawn ? spawn.cameraHeight ?? 1.6 : 1.6);
  const yaw = useSpawn ? spawn.cameraYaw ?? 0 : 0;
  const pitch = useSpawn ? spawn.cameraPitch ?? 0 : 0;
  return { levelId: level.id, position: [x, y, z], target: [x - 3 * Math.sin(yaw) * Math.cos(pitch), y + 3 * Math.sin(pitch), z - 3 * Math.cos(yaw) * Math.cos(pitch)] };
}
