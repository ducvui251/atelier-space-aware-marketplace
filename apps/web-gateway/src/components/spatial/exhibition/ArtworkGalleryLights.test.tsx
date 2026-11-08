import * as React from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { ArtworkGalleryLights } from "./ArtworkGalleryLights";
import type { PlacedArtwork } from "./ExhibitionLiveScene";
import { GALLERY_ARTWORK_SLOTS } from "@atelier/contracts";

const hooks = vi.hoisted(() => ({ cells: new Map<string, unknown[]>(), key: "", index: 0 }));
vi.mock("react", async original => ({
  ...await original<typeof React>(),
  useMemo: (factory: () => unknown) => factory(),
  useRef: (initial: unknown) => ({ current: initial }),
  useState: (initial: unknown) => {
    const key = hooks.key, index = hooks.index++;
    const cells = hooks.cells.get(key) ?? [];
    if (!(index in cells)) cells[index] = initial;
    hooks.cells.set(key, cells);
    return [cells[index], (update: unknown) => { cells[index] = typeof update === "function" ? update(cells[index]) : update; }];
  },
}));
vi.mock("@react-three/drei", () => ({ useCursor: vi.fn() }));
vi.mock("@react-three/fiber", () => ({ useFrame: vi.fn() }));
const artworks = [0, 1].map(index => ({ artwork: { id: `art-${index}` }, placement: { id: `placement-${index}`, wallId: `premade-vr-gallery-round-baked-${index}`, positionX: index, positionY: 1.5, positionZ: 2 } })) as PlacedArtwork[];

beforeEach(() => { vi.stubGlobal("React", React); hooks.cells.clear(); });
afterEach(() => vi.unstubAllGlobals());
function lamp(index: number, interactive = true) {
  const tree = ArtworkGalleryLights({ artworks, interactive });
  const child = tree!.props.children[0][index];
  hooks.key = child.key; hooks.index = 0;
  return child.type(child.props);
}
const click = (delta = 0) => ({ delta, stopPropagation: vi.fn() });
/** The lamp's emissive face is its last mesh; it glows only while switched on. */
const isOn = (tree: React.ReactElement) => {
  const face = (tree.props as { children: React.ReactElement<{ children: React.ReactElement<{ color: string }>[] }>[] }).children.at(-1)!;
  return face.props.children[1].props.color === "#ffe4b0";
};
/** Renders function components in place (hooks keyed by element key) and counts the spot lights mounted. */
function countSpotLights(node: React.ReactNode): number {
  if (Array.isArray(node)) return node.reduce((sum: number, child) => sum + countSpotLights(child), 0);
  if (!node || typeof node !== "object" || !("type" in node)) return 0;
  const element = node as React.ReactElement<{ children?: React.ReactNode }>;
  if (typeof element.type === "function") {
    hooks.key = element.key ?? hooks.key; hooks.index = 0;
    return countSpotLights((element.type as (props: unknown) => React.ReactNode)(element.props));
  }
  return (element.type === "spotLight" ? 1 : 0) + countSpotLights(element.props.children);
}

it("starts off, switches on when its fixture is clicked, and switches off on the next click", () => {
  expect(isOn(lamp(0))).toBe(false);
  const event = click(); lamp(0).props.onClick(event);
  expect(event.stopPropagation).toHaveBeenCalled();
  expect(isOn(lamp(0))).toBe(true);
  expect(isOn(lamp(1))).toBe(false);
  lamp(1).props.onClick(click());
  expect(isOn(lamp(0))).toBe(true);
  expect(isOn(lamp(1))).toBe(true);
  lamp(0).props.onClick(click());
  expect(isOn(lamp(0))).toBe(false);
  expect(isOn(lamp(1))).toBe(true);
});

it("switching a lamp does not change the number of mounted lights", () => {
  const before = countSpotLights(ArtworkGalleryLights({ artworks }));
  lamp(0).props.onClick(click());
  expect(isOn(lamp(0))).toBe(true);
  expect(countSpotLights(ArtworkGalleryLights({ artworks }))).toBe(before);
  expect(before).toBe(2);
});

it("caps the switched-lamp pool at 8 lights however many lamps a room has", () => {
  const crowded = GALLERY_ARTWORK_SLOTS["hallwyl-museum-first-floor"].map((slot, index) => ({
    artwork: { id: `hallwyl-${index}` }, placement: { id: `hallwyl-${index}`, wallId: `premade-hallwyl-museum-first-floor-${index}`, positionX: slot.center[0], positionY: slot.center[1], positionZ: slot.center[2] },
  })) as PlacedArtwork[];
  expect(countSpotLights(ArtworkGalleryLights({ artworks: crowded, mode: "fixture" }))).toBe(8);
});

it("ignores look-around drags and clicks while viewer interactions are paused", () => {
  lamp(0).props.onClick(click(40));
  expect(isOn(lamp(0))).toBe(false);
  lamp(0, false).props.onClick(click());
  expect(isOn(lamp(0))).toBe(false);
});

it("supports source-only lighting with no fixture meshes or switch targets", () => {
  const tree = ArtworkGalleryLights({ artworks, mode: "source" });
  expect(tree!.props.children[0]).toEqual([null, null]);
  expect(tree!.props.children[1].props.layouts).toHaveLength(2);
});

it("automatically removes fixtures in Hallwyl's stacked display and permits an explicit override", () => {
  const crowded = GALLERY_ARTWORK_SLOTS["hallwyl-museum-first-floor"].map((slot, index) => ({
    artwork: { id: `hallwyl-${index}` }, placement: { id: `hallwyl-${index}`, wallId: `premade-hallwyl-museum-first-floor-${index}`, positionX: slot.center[0], positionY: slot.center[1], positionZ: slot.center[2] },
  })) as PlacedArtwork[];
  const automatic = ArtworkGalleryLights({ artworks: crowded });
  expect(automatic!.props.children[1].props.layouts.length).toBeGreaterThan(0);
  const forced = ArtworkGalleryLights({ artworks: crowded, mode: "fixture" });
  expect(forced!.props.children[0].filter(Boolean)).toHaveLength(crowded.length);
  expect(forced!.props.children[1].props.layouts).toHaveLength(0);
});
