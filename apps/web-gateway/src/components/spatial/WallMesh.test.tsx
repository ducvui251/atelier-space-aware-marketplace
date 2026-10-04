import type { ThreeEvent } from "@react-three/fiber";
import React from "react";
import { afterEach, expect, it, vi } from "vitest";
import { WallMesh } from "./WallMesh";

vi.mock("./concrete-texture", () => ({ getWallTextureMaps: () => ({}) }));
afterEach(() => vi.unstubAllGlobals());

it("selects a wall on a left click while allowing drawing drags and camera gestures", () => {
  vi.stubGlobal("React", React);
  const onSelect = vi.fn();
  const result = WallMesh({
    wall: { id: "wall", start: [0, 0], end: [4, 0], height: 4, thickness: 0.15 },
    wallColor: "#ffffff", allowPointerThrough: true, onSelect,
  })!;
  const group = result.props.children[0];
  expect(group.props.onPointerDown).toBeUndefined();
  const click = (button: number, altKey: boolean, delta: number) =>
    group.props.onClick({ button, altKey, delta, stopPropagation: vi.fn() } as unknown as ThreeEvent<MouseEvent>);
  click(0, false, 0);
  click(0, false, 20);
  click(0, true, 0);
  click(2, false, 0);
  expect(onSelect).toHaveBeenCalledTimes(1);
});
