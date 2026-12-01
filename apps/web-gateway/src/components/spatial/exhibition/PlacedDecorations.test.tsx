import * as React from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { ExhibitionSceneDecoration, ExhibitionSceneLevel } from "@atelier/contracts";
import { PlacedDecorations } from "./PlacedDecorations";

beforeEach(() => { vi.stubGlobal("React", React); });
afterEach(() => vi.unstubAllGlobals());

const levels = [{ id: "upper", elevation: 4.2 }] as ExhibitionSceneLevel[];
const bench: ExhibitionSceneDecoration = { id: "a", levelId: "upper", kind: "bench", position: [2, -3], rotationY: 2.5 };

interface PropElement {
  position: [number, number, number];
  rotation: [number, number, number];
  onClick?: (event: { button: number; altKey: boolean; delta: number; stopPropagation: () => void }) => void;
  onPointerDown?: (event: { button: number; altKey: boolean; stopPropagation: () => void }) => void;
  children: React.ReactElement<{ file: string; position: [number, number]; scale: number }>;
}
function placed(props: Parameters<typeof PlacedDecorations>[0]) {
  const children = (PlacedDecorations(props).props as { children: (React.ReactElement<PropElement> | null)[] }).children;
  return children.filter((child): child is React.ReactElement<PropElement> => Boolean(child));
}

it("stands each prop on its level with its rotation and catalog scale, skipping unknown levels", () => {
  const items = placed({ decorations: [bench, { ...bench, id: "b", levelId: "gone" }], levels });
  expect(items).toHaveLength(1);
  expect(items[0].props.position).toEqual([2, 4.2, -3]);
  expect(items[0].props.rotation).toEqual([0, 2.5, 0]);
  expect(items[0].props.children.props).toEqual({ file: "bench.glb", position: [0, 0], scale: 0.7 });
});

it("selects only on a left click without Alt or a drag, and ignores clicks without a selection handler", () => {
  const onSelect = vi.fn();
  const [item] = placed({ decorations: [bench], levels, onSelect });
  const stopPropagation = vi.fn();
  for (const [button, altKey, delta] of [[2, false, 0], [1, false, 0], [0, true, 0], [0, false, 3]] as const) {
    item.props.onClick!({ button, altKey, delta, stopPropagation });
  }
  expect(onSelect).not.toHaveBeenCalled();
  expect(stopPropagation).not.toHaveBeenCalled();
  item.props.onClick!({ button: 0, altKey: false, delta: 2, stopPropagation });
  expect(onSelect.mock.calls).toEqual([["a"]]);
  expect(stopPropagation).toHaveBeenCalledOnce();
  expect(placed({ decorations: [bench], levels })[0].props.onClick).toBeUndefined();
});

it("a prop with a selection handler keeps a left press from the walls and floor behind it", () => {
  const [item] = placed({ decorations: [bench], levels, onSelect: vi.fn() });
  const stopPropagation = vi.fn();
  for (const [button, altKey] of [[2, false], [1, false], [0, true]] as const) item.props.onPointerDown!({ button, altKey, stopPropagation });
  expect(stopPropagation).not.toHaveBeenCalled();
  item.props.onPointerDown!({ button: 0, altKey: false, stopPropagation });
  expect(stopPropagation).toHaveBeenCalledOnce();
  expect(placed({ decorations: [bench], levels })[0].props.onPointerDown).toBeUndefined();
});
