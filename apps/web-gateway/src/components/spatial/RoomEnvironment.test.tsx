import { expect, it, vi } from "vitest";
import * as React from "react";
import { deriveRoofLoops } from "./roof-geometry";

vi.mock("react", async (original) => ({ ...await original<typeof import("react")>(), useMemo: (create: () => unknown) => create() }));
vi.mock("./ExhibitionSceneRenderer", () => ({ ExhibitionSceneRenderer: () => null }));
import { RoomEnvironment } from "./RoomEnvironment";

it("preserves the saved custom level so walls and roofs are rendered on it", () => {
  vi.stubGlobal("React", React);
  const levelId = "custom-ground";
  const points: [number, number][] = [[-5, -5], [5, -5], [5, 5], [-5, 5]];
  const walls = points.map((start, index) => ({ id: `wall-${index}`, levelId, start, end: points[(index + 1) % 4], height: 4, thickness: 0.15 }));
  const result = RoomEnvironment({ levelId, width: 50, depth: 50, wallSegments: walls });
  const { level, walls: renderedWalls } = result.props;
  expect(level.id).toBe(levelId);
  expect(renderedWalls.filter((wall: typeof walls[number]) => wall.levelId === level.id)).toHaveLength(4);
  expect(deriveRoofLoops({ levels: [level], walls: renderedWalls })).toHaveLength(1);
  vi.unstubAllGlobals();
});
