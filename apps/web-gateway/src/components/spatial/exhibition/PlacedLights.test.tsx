import * as React from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { ExhibitionSceneLevel, ExhibitionSceneLight } from "@atelier/contracts";
import { Vector3 } from "three";
import { PlacedLights, worldPlacedLights } from "./PlacedLights";

vi.mock("react", async original => ({
  ...await original<typeof React>(),
  useMemo: (factory: () => unknown) => factory(),
}));

beforeEach(() => vi.stubGlobal("React", React));
afterEach(() => vi.unstubAllGlobals());

const levels = [{ id: "ground", elevation: 3 }] as ExhibitionSceneLevel[];
const source = (id: string): ExhibitionSceneLight => ({ id, levelId: "ground", type: "source", position: [1, 2, 1], color: "#ffffff", intensity: 5, distance: 8 });

it("keeps every placed point light at its configured position and switches their intensities together", () => {
  const lights = Array.from({ length: 32 }, (_, index): ExhibitionSceneLight => ({
    ...source(`p${index}`), position: [index - 16, 2, 1], intensity: index + 1,
  }));
  const render = (on: boolean) => React.Children.toArray(PlacedLights({ lights, levels, on }).props.children);

  expect(React.Children.toArray(PlacedLights({ lights: [], levels }).props.children)).toEqual([]);
  for (const on of [true, false, true]) {
    const rendered = render(on);
    expect(rendered).toHaveLength(lights.length);
    rendered.forEach((element, index) => {
      const light = lights[index];
      expect(element).toMatchObject({
        type: "pointLight",
        props: {
          position: new Vector3(light.position[0], 5, 1),
          color: light.color,
          distance: light.distance,
          intensity: on ? light.intensity : 0,
        },
      });
    });
  }
});

it("shows a selectable marker for each light in the editor", () => {
  const onSelect = vi.fn();
  const tree = PlacedLights({ lights: [source("a"), source("b")], levels, editor: true, onSelect })!;
  expect(tree.props.children[0]).toHaveLength(2);
  const marker = (tree.props.children[0] as React.ReactElement<{ onClick: (event: unknown) => void }>[])[1];
  marker.props.onClick({ delta: 0, stopPropagation: vi.fn() });
  expect(onSelect).toHaveBeenCalledWith("b");
  marker.props.onClick({ delta: 10, stopPropagation: vi.fn() });
  expect(onSelect).toHaveBeenCalledTimes(1);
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
