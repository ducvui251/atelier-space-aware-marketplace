import React from "react";
import { afterEach, expect, it, vi } from "vitest";
import { createDefaultScene } from "../exhibition-editor/editor-state";
import { ExhibitionSceneRenderer } from "./ExhibitionSceneRenderer";

vi.mock("react", async (importOriginal) => ({
  ...await importOriginal<typeof import("react")>(),
  useMemo: (factory: () => unknown) => factory(),
  useEffect: () => undefined,
  useContext: () => false,
}));
vi.mock("@react-three/fiber", async (importOriginal) => {
  const { Texture } = await import("three");
  return { ...await importOriginal<typeof import("@react-three/fiber")>(), useLoader: (_loader: unknown, urls: string[]) => urls.map(() => new Texture()) };
});
vi.mock("./concrete-texture", () => ({ useConcreteTexture: () => undefined }));
afterEach(() => vi.unstubAllGlobals());

type TestClick = { button: number; altKey: boolean; delta: number; stopPropagation: () => void; point?: { x: number; z: number } };
interface SceneElementProps {
  children?: React.ReactNode;
  onClick?: (event: TestClick) => void;
  onPointerDown?: (event: Pick<TestClick, "button" | "altKey" | "stopPropagation">) => void;
  holes?: [number, number][][];
  opacity?: number;
  selected?: boolean;
  rise?: number;
  path?: string;
  elevation?: number;
}


it("selects doors and stairs only on LMB clicks and blocks placement behind them", () => {
  vi.stubGlobal("React", React);
  const scene = createDefaultScene();
  const level = scene.levels[0];
  const onSelectStructure = vi.fn();
  const tree = ExhibitionSceneRenderer({
    level, walls: [{ id: "wall", start: [0, 0], end: [6, 0], height: 4, thickness: 0.15 }],
    doors: [{ id: "door", levelId: level.id, wallId: "wall", type: "single", along: 2 }],
    stairs: [{ id: "stair", levelId: level.id, type: "straight", position: [0, 0] }], onSelectStructure,
  });
  const selectable: React.ReactElement<SceneElementProps>[] = [];
  function visit(node: React.ReactNode) {
    if (Array.isArray(node)) { node.forEach(visit); return; }
    if (!React.isValidElement<SceneElementProps>(node)) return;
    if (node.type === "group" && node.props.onClick) selectable.push(node);
    visit(node.props.children);
  }
  visit(tree);
  expect(selectable).toHaveLength(2);
  for (const group of selectable) {
    const stopPropagation = vi.fn();
    group.props.onPointerDown!({ button: 0, altKey: false, stopPropagation });
    expect(stopPropagation).toHaveBeenCalledOnce();
    for (const [button, altKey, delta] of [[2, false, 0], [0, true, 0], [0, false, 20]] as const) {
      group.props.onClick!({ button, altKey, delta, stopPropagation });
    }
    expect(onSelectStructure).not.toHaveBeenCalled();
  }
  selectable[0].props.onClick!({ button: 0, altKey: false, delta: 0, stopPropagation: vi.fn() });
  selectable[1].props.onClick!({ button: 0, altKey: false, delta: 0, stopPropagation: vi.fn() });
  expect(onSelectStructure.mock.calls).toEqual([["door", "door"], ["stair", "stair"]]);
});


it("cuts stair openings from upper floors and lower ceilings, keeps viewer floors opaque, and forwards stair clicks", () => {
  vi.stubGlobal("React", React);
  const scene = createDefaultScene();
  scene.levels.push({ id: "upper", name: "Upper", elevation: 4.2, floor: { width: 20, depth: 20 } });
  const level = scene.levels[0];
  scene.walls = scene.levels.flatMap((item) => [
    { id: `${item.id}-a`, levelId: item.id, start: [-5, -5] as [number, number], end: [5, -5] as [number, number], height: 4, thickness: 0.15 },
    { id: `${item.id}-b`, levelId: item.id, start: [5, -5] as [number, number], end: [5, 5] as [number, number], height: 4, thickness: 0.15 },
    { id: `${item.id}-c`, levelId: item.id, start: [5, 5] as [number, number], end: [-5, 5] as [number, number], height: 4, thickness: 0.15 },
    { id: `${item.id}-d`, levelId: item.id, start: [-5, 5] as [number, number], end: [-5, -5] as [number, number], height: 4, thickness: 0.15 },
  ]);
  const onStairWalk = vi.fn();
  const tree = ExhibitionSceneRenderer({ level, levels: scene.levels, walls: scene.walls,
    stairs: [{ id: "stairs", levelId: level.id, toLevelId: "upper", type: "straight", position: [0, 0] }], onStairWalk });
  const elements: React.ReactElement<SceneElementProps>[] = [];
  function visit(node: React.ReactNode) {
    if (Array.isArray(node)) { node.forEach(visit); return; }
    if (!React.isValidElement<SceneElementProps>(node)) return;
    elements.push(node); visit(node.props.children);
  }
  visit(tree);
  const floors = elements.filter((item) => item.type === RoomFloor);
  const ceilings = elements.filter((item) => item.type === CeilingMesh);
  expect(floors.map((item) => item.props.holes!.length)).toEqual([0, 1]);
  expect(ceilings.map((item) => item.props.holes!.length)).toEqual([1, 0]);
  expect(floors.every((item) => item.props.opacity === 1 && !item.props.selected)).toBe(true);
  const stairs = elements.find((item) => item.type === StaircaseMesh)!;
  expect(stairs.props.rise).toBe(4.2);
  const selectable = elements.find((item) => item.type === "group" && item.props.onClick)!;
  const event = { button: 0, altKey: false, delta: 0, point: { x: 0, z: 1 }, stopPropagation: vi.fn() };
  selectable.props.onClick!(event);
  expect(onStairWalk).toHaveBeenCalledWith(event);
});

import { RoomFloor } from "./RoomFloor";
import { CeilingMesh } from "./CeilingMesh";
import { StaircaseMesh } from "./StaircaseMesh";
import { Mesh, MeshBasicMaterial, DoubleSide, Raycaster, Vector3 } from "three";

it("leaves actual raycastable holes and makes the last tread meet the destination elevation", () => {
  vi.stubGlobal("React", React);
  const loop = { levelId: "upper", wallIds: [], points: [[-5, -5], [5, -5], [5, 5], [-5, 5]] as [number, number][], minimumWallHeight: 4, ceilingElevation: 4 };
  const holes: [number, number][][] = [[[-0.55, -2], [-0.55, 2], [0.55, 2], [0.55, -2]]];
  const floor = RoomFloor({ loop, holes, elevation: 4.2, color: "white", roughness: 1, metalness: 0 })!;
  const ceiling = CeilingMesh({ loop, holes })!;
  for (const element of [floor, ceiling]) {
    const mesh = new Mesh(element.props.geometry, new MeshBasicMaterial({ side: DoubleSide }));
    mesh.position.fromArray(element.props.position); mesh.rotation.fromArray(element.props.rotation); mesh.updateMatrixWorld();
    expect(new Raycaster(new Vector3(0, 10, 0), new Vector3(0, -1, 0)).intersectObject(mesh)).toHaveLength(0);
    expect(new Raycaster(new Vector3(3, 10, 0), new Vector3(0, -1, 0)).intersectObject(mesh).length).toBeGreaterThan(0);
    mesh.geometry.dispose(); (mesh.material as MeshBasicMaterial).dispose();
  }
  for (const type of ["straight", "l-left", "l-right", "u-left", "u-right"] as const) {
    const mesh = StaircaseMesh({ stair: { id: "stairs", levelId: "lower", type, position: [0, 0] }, elevation: 2, rise: 4.2 });
    const treads = React.Children.toArray(mesh.props.children) as React.ReactElement<{ position: [number, number, number]; size: [number, number, number] }>[];
    const last = treads.at(-1)!;
    expect(last.props.position[1] + last.props.size[1] / 2).toBeCloseTo(4.2);
    expect(mesh.props.position[1]).toBe(2);
  }
});


it("keeps the imported gallery on its original floor when the visitor changes levels", () => {
  vi.stubGlobal("React", React);
  const lower = { id: "lower", name: "Lower", elevation: 2, floor: { width: 50, depth: 50 } };
  const upper = { ...lower, id: "upper", elevation: 6.2 };
  const tree = ExhibitionSceneRenderer({ level: upper, levels: [lower, upper], walls: [], templateId: "art-gallery", waitForAssets: true });
  const elements: React.ReactElement<SceneElementProps>[] = [];
  function visit(node: React.ReactNode) {
    if (Array.isArray(node)) { node.forEach(visit); return; }
    if (!React.isValidElement<SceneElementProps>(node)) return;
    elements.push(node); visit(node.props.children);
  }
  visit(tree);
  const model = elements.find((item) => typeof item.props.path === "string" && item.props.path.includes("pre-made-models"));
  expect(model?.props.elevation).toBe(2);
  expect(elements.filter((item) => item.type === RoomFloor)).toHaveLength(1);
});
