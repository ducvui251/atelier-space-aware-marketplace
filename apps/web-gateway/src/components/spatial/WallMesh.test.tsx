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

it("selects walls on click rather than camera pointer-down gestures", () => {
  vi.stubGlobal("React", React);
  const onSelect = vi.fn();
  const onWallPointerDown = vi.fn();
  const result = WallMesh({ wall: { id: "wall", start: [0, 0], end: [6, 0], height: 4, thickness: 0.15 }, wallColor: "#fff", onSelect, onWallPointerDown })!;
  const group = result.props.children[0];
  group.props.onPointerDown({ button: 2, altKey: false, stopPropagation: vi.fn() });
  group.props.onPointerDown({ button: 0, altKey: true, stopPropagation: vi.fn() });
  expect(onWallPointerDown).not.toHaveBeenCalled();
  group.props.onPointerDown({ button: 0, altKey: false, stopPropagation: vi.fn() });
  expect(onSelect).not.toHaveBeenCalled();
  group.props.onClick({ button: 0, altKey: false, delta: 0, stopPropagation: vi.fn() });
  expect(onSelect).toHaveBeenCalledOnce();
});

it("selects a window without bubbling to wall placement or camera gestures", () => {
  vi.stubGlobal("React", React);
  const onSelectWindow = vi.fn();
  const result = WallMesh({
    wall: { id: "wall", start: [0, 0], end: [6, 0], height: 4, thickness: 0.15 }, wallColor: "#fff", onSelectWindow,
    windows: [{ id: "window", wallId: "wall", along: 3, width: 1.4, height: 1.5, bottom: 1.25 }],
  })!;
  const window = result.props.children[0].props.children[1][0];
  const stopPropagation = vi.fn();
  window.props.onPointerDown({ button: 0, altKey: false, stopPropagation });
  expect(stopPropagation).toHaveBeenCalledOnce();
  for (const [button, altKey, delta] of [[2, false, 0], [0, true, 0], [0, false, 20]]) {
    window.props.onClick({ button, altKey, delta, stopPropagation });
  }
  expect(onSelectWindow).not.toHaveBeenCalled();
  window.props.onClick({ button: 0, altKey: false, delta: 0, stopPropagation });
  expect(onSelectWindow).toHaveBeenCalledWith("window");
});
