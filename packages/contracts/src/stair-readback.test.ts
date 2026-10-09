import { expect, it, vi } from "vitest";
const { query } = vi.hoisted(() => ({ query: vi.fn() }));
vi.mock("../../persistence/src/index", () => ({ query }));
vi.mock("../../config/src/service-client", () => ({ requestInternalService: vi.fn() }));
import { findExhibitionById, updateExhibition } from "../../../services/room-preview-service/src/infrastructure/exhibition-repository";

it("writes and reads connected stairs in the existing version-1 scene JSON", async () => {
  const stair = { id: "stairs", levelId: "ground", toLevelId: "upper", type: "l-left", position: [3, 4], rotationY: 1.2 };
  const scene = { version: 1 as const, activeLevelId: "ground", walls: [], stairs: [stair], levels: [
    { id: "ground", name: "Ground", elevation: 0, floor: { width: 20, depth: 20 } },
    { id: "upper", name: "Upper", elevation: 4.2, floor: { width: 20, depth: 20 } },
  ] };
  const row = { id: "exhibition", scene_document: JSON.stringify(scene) };
  query.mockResolvedValue([row]);
  await updateExhibition("exhibition", { scene: scene as never });
  expect(query.mock.calls.some(([, values]) => values?.includes(JSON.stringify(scene)))).toBe(true);
  const saved = await findExhibitionById("exhibition");
  expect(saved?.scene?.stairs).toEqual([stair]);
});
