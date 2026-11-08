import * as React from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { ExhibitionSceneLevel, ExhibitionSceneLight } from "@atelier/contracts";
import { Vector3 } from "three";
import { PlacedLights, placedLightCandidates, poolPlacedLights, worldPlacedLights } from "./PlacedLights";

const hooks = vi.hoisted(() => ({ cells: new Map<string, unknown[]>(), key: "", index: 0 }));
vi.mock("react", async original => ({
  ...await original<typeof React>(),
  useMemo: (factory: () => unknown) => factory(),
  useRef: (initial: unknown) => ({ current: initial }),
  useState: (initial: unknown) => {
    const key = hooks.key, index = hooks.index++;
    const cells = hooks.cells.get(key) ?? [];
    if (!(index in cells)) cells[index] = typeof initial === "function" ? (initial as () => unknown)() : initial;
    hooks.cells.set(key, cells);
    return [cells[index], (update: unknown) => { cells[index] = typeof update === "function" ? update(cells[index]) : update; }];
  },
}));
vi.mock("@react-three/fiber", () => ({ useFrame: vi.fn() }));

beforeEach(() => { vi.stubGlobal("React", React); hooks.cells.clear(); hooks.key = ""; });
afterEach(() => vi.unstubAllGlobals());

const levels = [{ id: "ground", elevation: 3 }] as ExhibitionSceneLevel[];
const spot = (id: string): ExhibitionSceneLight => ({ id, levelId: "ground", type: "fixture", position: [0, 2, 0], rotation: [0, 0, 0], color: "#ffffff", intensity: 5, distance: 8 });
const point = (id: string): ExhibitionSceneLight => ({ id, levelId: "ground", type: "source", position: [1, 2, 1], color: "#ffffff", intensity: 5, distance: 8 });

/** Renders function components in place (hooks keyed by element key) and counts the lights mounted. */
function countLights(node: React.ReactNode): { spot: number; point: number } {
  const total = { spot: 0, point: 0 };
  const visit = (child: React.ReactNode) => {
    if (Array.isArray(child)) { child.forEach(visit); return; }
    if (!child || typeof child !== "object" || !("type" in child)) return;
    const element = child as React.ReactElement<{ children?: React.ReactNode }>;
    if (typeof element.type === "function") {
      hooks.key = element.key ?? hooks.key; hooks.index = 0;
      visit((element.type as (props: unknown) => React.ReactNode)(element.props));
      return;
    }
    if (element.type === "spotLight") total.spot += 1;
    if (element.type === "pointLight") total.point += 1;
    visit(element.props.children);
  };
  visit(node);
  return total;
}
/** Renders one PlacedLight under its own hook key and returns its clickable fixture. */
function fixture(lights: ExhibitionSceneLight[], id: string) {
  const tree = PlacedLights({ lights, levels })!;
  const element = (tree.props.children[0] as React.ReactElement[]).find((child) => child?.key === id)!;
  hooks.key = id; hooks.index = 0;
  const rendered = (element.type as (props: unknown) => React.ReactElement<{ children: React.ReactElement<{ onClick: (event: unknown) => void }> }>)(element.props);
  return rendered.props.children;
}

it("mounts one pooled light per placed light, up to 8 spot and 4 point lights", () => {
  expect(countLights(PlacedLights({ lights: [], levels }))).toEqual({ spot: 0, point: 0 });
  expect(countLights(PlacedLights({ lights: [spot("a"), point("b")], levels }))).toEqual({ spot: 1, point: 1 });
  const many = Array.from({ length: 16 }, (_, i) => [spot(`s${i}`), point(`p${i}`)]).flat();
  expect(countLights(PlacedLights({ lights: many, levels }))).toEqual({ spot: 8, point: 4 });
});

it("switching a placed light off does not change the number of mounted lights", () => {
  const lights = [spot("a"), point("b")];
  const before = countLights(PlacedLights({ lights, levels }));
  fixture(lights, "a").props.onClick({ delta: 0, stopPropagation: vi.fn() });
  expect(countLights(PlacedLights({ lights, levels }))).toEqual(before);
});

it("a switched-off placed light is not assigned a pooled light, except in the editor", () => {
  const world = worldPlacedLights([spot("a"), point("b")], levels);
  expect(placedLightCandidates(world, new Set(["a"]), false).map((entry) => entry.light.id)).toEqual(["b"]);
  expect(placedLightCandidates(world, new Set(["a"]), true).map((entry) => entry.light.id)).toEqual(["a", "b"]);
});

it("lights every placed light that fits the pool however far the camera is (editor overview, gizmo's local frame)", () => {
  const far = worldPlacedLights([{ ...spot("a"), position: [30, 2, 30] }], levels);
  const chosen = poolPlacedLights(far, new Vector3(0, 40, 90), new Vector3(0, 0, -1), 8);
  expect(chosen).toHaveLength(1);
  expect(chosen[0].intensity).toBe(5);
  expect(chosen[0].distance).toBe(8);
});

it("gives the pool's slots to the nearest lights when there are more lights than slots", () => {
  const row = worldPlacedLights(Array.from({ length: 10 }, (_, i) => ({ ...spot(`s${i}`), position: [0, 2, -(i + 1) * 5] as [number, number, number] })), levels);
  const chosen = poolPlacedLights(row, new Vector3(0, 5, 0), new Vector3(0, 0, -1), 8);
  expect(chosen).toHaveLength(8);
  expect(chosen.map((light) => light.position.z)).toEqual([-5, -10, -15, -20, -25, -30, -35, -40]);
});

it("places lights relative to their level and aims spots along their local -Z axis", () => {
  const [turned] = worldPlacedLights([{ ...spot("a"), rotation: [0, Math.PI / 2, 0] }], levels);
  expect(turned.position.toArray()).toEqual([0, 5, 0]);
  expect(turned.target.x).toBeCloseTo(-1);
  expect(turned.target.y).toBeCloseTo(5);
  expect(turned.target.z).toBeCloseTo(0);
  expect(worldPlacedLights([{ ...spot("x"), levelId: "missing" }], levels)).toEqual([]);
});
