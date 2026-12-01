import * as React from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { ExhibitionSceneLevel, ExhibitionSceneLight } from "@atelier/contracts";
import { Vector3 } from "three";
import { PlacedLights, poolPlacedLights, worldPlacedLights } from "./PlacedLights";

vi.mock("react", async original => ({
  ...await original<typeof React>(),
  useMemo: (factory: () => unknown) => factory(),
  useRef: (initial: unknown) => ({ current: initial }),
}));
vi.mock("@react-three/fiber", () => ({ useFrame: vi.fn() }));

beforeEach(() => vi.stubGlobal("React", React));
afterEach(() => vi.unstubAllGlobals());

const levels = [{ id: "ground", elevation: 3 }] as ExhibitionSceneLevel[];
const source = (id: string): ExhibitionSceneLight => ({ id, levelId: "ground", type: "source", position: [1, 2, 1], color: "#ffffff", intensity: 5, distance: 8 });

/** Renders function components in place and counts the lights and meshes mounted. */
function count(node: React.ReactNode): { spot: number; point: number; mesh: number } {
  const total = { spot: 0, point: 0, mesh: 0 };
  const visit = (child: React.ReactNode) => {
    if (Array.isArray(child)) { child.forEach(visit); return; }
    if (!child || typeof child !== "object" || !("type" in child)) return;
    const element = child as React.ReactElement<{ children?: React.ReactNode }>;
    if (typeof element.type === "function") { visit((element.type as (props: unknown) => React.ReactNode)(element.props)); return; }
    if (element.type === "spotLight") total.spot += 1;
    if (element.type === "pointLight") total.point += 1;
    if (element.type === "mesh") total.mesh += 1;
    visit(element.props.children);
  };
  visit(node);
  return total;
}

it("mounts only pooled point lights, up to 8, and no visible objects for visitors", () => {
  expect(count(PlacedLights({ lights: [], levels }))).toEqual({ spot: 0, point: 0, mesh: 0 });
  expect(count(PlacedLights({ lights: [source("a"), source("b")], levels }))).toEqual({ spot: 0, point: 2, mesh: 0 });
  const many = Array.from({ length: 20 }, (_, i) => source(`p${i}`));
  expect(count(PlacedLights({ lights: many, levels }))).toEqual({ spot: 0, point: 8, mesh: 0 });
});

it("shows a selectable marker for each light in the editor", () => {
  const onSelect = vi.fn();
  const tree = PlacedLights({ lights: [source("a"), source("b")], levels, editor: true, onSelect })!;
  expect(count(tree).mesh).toBe(2);
  const marker = (tree.props.children[0] as React.ReactElement<{ onClick: (event: unknown) => void }>[])[1];
  marker.props.onClick({ delta: 0, stopPropagation: vi.fn() });
  expect(onSelect).toHaveBeenCalledWith("b");
  marker.props.onClick({ delta: 10, stopPropagation: vi.fn() });
  expect(onSelect).toHaveBeenCalledTimes(1);
});

it("lights every placed light that fits the pool however far the camera is (editor overview, gizmo's local frame)", () => {
  const far = worldPlacedLights([{ ...source("a"), position: [30, 2, 30] }], levels);
  const chosen = poolPlacedLights(far, new Vector3(0, 40, 90), new Vector3(0, 0, -1), 8);
  expect(chosen).toHaveLength(1);
  expect(chosen[0].intensity).toBe(5);
  expect(chosen[0].distance).toBe(8);
});

it("gives the pool's slots to the nearest lights when there are more lights than slots", () => {
  const row = worldPlacedLights(Array.from({ length: 10 }, (_, i) => ({ ...source(`s${i}`), position: [0, 2, -(i + 1) * 5] as [number, number, number] })), levels);
  const chosen = poolPlacedLights(row, new Vector3(0, 5, 0), new Vector3(0, 0, -1), 8);
  expect(chosen).toHaveLength(8);
  expect(chosen.map((light) => light.position.z)).toEqual([-5, -10, -15, -20, -25, -30, -35, -40]);
});

it("places lights relative to their level", () => {
  const [placed] = worldPlacedLights([source("a")], levels);
  expect(placed.position.toArray()).toEqual([1, 5, 1]);
  expect(worldPlacedLights([{ ...source("x"), levelId: "missing" }], levels)).toEqual([]);
});

it("an editor marker with a selection handler keeps a left press from the floor and walls behind it", () => {
  type Press = { onPointerDown?: (event: { button: number; altKey: boolean; stopPropagation: () => void }) => void };
  const marker = (props: { editor?: boolean; onSelect?: (id: string) => void }) =>
    (PlacedLights({ lights: [source("a")], levels, ...props })!.props.children[0] as React.ReactElement<Press>[] | null)?.[0];

  const press = marker({ editor: true, onSelect: vi.fn() })!.props.onPointerDown!;
  const stopPropagation = vi.fn();
  press({ button: 2, altKey: false, stopPropagation });
  press({ button: 1, altKey: false, stopPropagation });
  press({ button: 0, altKey: true, stopPropagation });
  expect(stopPropagation).not.toHaveBeenCalled();
  press({ button: 0, altKey: false, stopPropagation });
  expect(stopPropagation).toHaveBeenCalledOnce();
  expect(marker({ editor: true })!.props.onPointerDown).toBeUndefined();
  expect(marker({ onSelect: vi.fn() })).toBeUndefined();
});
