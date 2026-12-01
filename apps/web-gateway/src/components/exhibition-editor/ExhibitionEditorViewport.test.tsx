import * as React from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { ExhibitionSceneDecoration } from "@atelier/contracts";
import { EditorDecorations, Ground } from "./ExhibitionEditorViewport";

// Components are called as plain functions here, so a ref is just a box that lives as long as the returned handlers.
vi.mock("react", async (original) => ({ ...await original<typeof React>(), useRef: (initial: unknown) => ({ current: initial }) }));

beforeEach(() => { vi.stubGlobal("React", React); });
afterEach(() => vi.unstubAllGlobals());

interface Press { button: number; altKey: boolean; pointerId: number; clientX: number; clientY: number; point: { x: number; z: number }; target: null; stopPropagation: () => void }
type Handlers = Record<"onPointerDown" | "onPointerUp" | "onPointerCancel", (event: Press) => void>;
const press = (patch: Partial<Press> = {}): Press => ({ button: 0, altKey: false, pointerId: 1, clientX: 100, clientY: 100, point: { x: 2, z: -3 }, target: null, stopPropagation: vi.fn(), ...patch });

function ground(onPlace = vi.fn()) {
  const handlers = Ground({ elevation: 0, onPointerDown: vi.fn(), onPointerUp: vi.fn(), onPointerCancel: vi.fn(), onPlace }).props as Handlers;
  return { ...handlers, onPlace };
}

it("places on a left click that moved no more than 2px, at the pressed point and only on release", () => {
  const floor = ground();
  floor.onPointerDown(press());
  expect(floor.onPlace).not.toHaveBeenCalled();
  floor.onPointerUp(press({ clientX: 102, point: { x: 9, z: 9 } }));
  expect(floor.onPlace.mock.calls).toEqual([[[2, -3]]]);
});

it("does not place after an orbit drag, a non-left or Alt press, a cancel, or another pointer's release", () => {
  const floor = ground();
  floor.onPointerDown(press());
  floor.onPointerUp(press({ clientX: 102, clientY: 102 }));
  for (const patch of [{ button: 1 }, { button: 2 }, { altKey: true }]) {
    floor.onPointerDown(press(patch));
    floor.onPointerUp(press(patch));
  }
  floor.onPointerDown(press());
  floor.onPointerCancel(press());
  floor.onPointerUp(press());
  floor.onPointerDown(press());
  floor.onPointerUp(press({ pointerId: 2 }));
  expect(floor.onPlace).not.toHaveBeenCalled();
});

const bench: ExhibitionSceneDecoration = { id: "a", levelId: "ground", kind: "bench", position: [0, 0], rotationY: 0 };
interface Wrapper { children: React.ReactElement<{ children: React.ReactElement<{ onSelect?: (id: string) => void }> }> }

it("lets only the active level's props be selected", () => {
  const onSelect = vi.fn();
  const elements = EditorDecorations({ decorations: [bench, { ...bench, id: "b", levelId: "upper" }], selectableLevelId: "ground", onSelect }) as React.ReactElement<Wrapper>[];
  expect(elements.map((element) => element.props.children.props.children.props.onSelect)).toEqual([onSelect, undefined]);
});

it("drops only the prop whose model fails to load", () => {
  const [element] = EditorDecorations({ decorations: [bench] }) as React.ReactElement<Wrapper>[];
  const Boundary = element.type as unknown as {
    new (props: { children: React.ReactNode }): React.Component<{ children: React.ReactNode }>;
    getDerivedStateFromError: (error: unknown) => object;
  };
  expect(element.key).toBe("a");
  const boundary = new Boundary(element.props);
  expect(boundary.render()).toBe(element.props.children);
  boundary.state = Boundary.getDerivedStateFromError(new Error("404"));
  expect(boundary.render()).toBeNull();
});
