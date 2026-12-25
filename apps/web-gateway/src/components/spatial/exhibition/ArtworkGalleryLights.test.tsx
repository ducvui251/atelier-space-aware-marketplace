import * as React from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { Vector3 } from "three";
import { ArtworkGalleryLights, fadedLights } from "./ArtworkGalleryLights";
import type { PlacedArtwork } from "./ExhibitionLiveScene";
import { GALLERY_ARTWORK_SLOTS } from "@atelier/contracts";

vi.mock("react", async original => ({ ...await original<typeof React>(), useMemo: (factory: () => unknown) => factory(), useRef: (initial: unknown) => ({ current: initial }) }));
vi.mock("@react-three/fiber", () => ({ useFrame: vi.fn() }));
const artworks = [0, 1].map(index => ({ artwork: { id: `art-${index}` }, placement: { id: `placement-${index}`, wallId: `premade-vr-gallery-round-baked-${index}`, positionX: index, positionY: 1.5, positionZ: 2 } })) as PlacedArtwork[];

beforeEach(() => { vi.stubGlobal("React", React); });
afterEach(() => vi.unstubAllGlobals());

/** Collects every element in the tree, expanding function components in place. */
function elements(node: React.ReactNode): React.ReactElement<Record<string, unknown>>[] {
  if (Array.isArray(node)) return node.flatMap(elements);
  if (!node || typeof node !== "object" || !("type" in node)) return [];
  const element = node as React.ReactElement<{ children?: React.ReactNode }>;
  const rendered = typeof element.type === "function" ? (element.type as (props: unknown) => React.ReactNode)(element.props) : element.props.children;
  return [element as React.ReactElement<Record<string, unknown>>, ...elements(rendered)];
}
it("lights every artwork with an invisible downlight: no lamp meshes, no switches, no point lights", () => {
  const tree = elements(ArtworkGalleryLights({ artworks }));
  expect(tree.filter(element => element.type === "mesh")).toHaveLength(0);
  expect(tree.filter(element => element.type === "spotLight")).toHaveLength(2);
  expect(tree.filter(element => element.type === "pointLight")).toHaveLength(0);
  expect(tree.some(element => "onClick" in element.props)).toBe(false);
});

it.each([
  { room: "gallery-3-fitz-favourites", maxActiveLights: 4, expected: 4 },
  { room: "hallwyl-museum-first-floor", maxActiveLights: undefined, expected: 8 },
])("caps the downlight pool at $expected in $room", ({ room, maxActiveLights, expected }) => {
  const crowded = GALLERY_ARTWORK_SLOTS[room].map((slot, index) => ({
    artwork: { id: `art-${index}` },
    placement: { id: `placement-${index}`, wallId: `premade-${room}-${index}`, positionX: slot.center[0], positionY: slot.center[1], positionZ: slot.center[2] },
  })) as PlacedArtwork[];
  expect(crowded.length).toBeGreaterThan(8);
  expect(elements(ArtworkGalleryLights({ artworks: crowded, maxActiveLights })).filter(element => element.type === "spotLight")).toHaveLength(expected);
});

it("renders nothing when no artwork sits on a premade slot", () => {
  const free = [{ artwork: { id: "a" }, placement: { id: "p", wallId: "wall-1", positionX: 0, positionY: 1, positionZ: 0 } }] as PlacedArtwork[];
  expect(ArtworkGalleryLights({ artworks: free })).toBeNull();
});

it("fades a light out toward the end of its reach", () => {
  const camera = { position: new Vector3(0, 1.6, 0) } as never;
  const light = (z: number) => ({ position: new Vector3(0, 2, z), target: new Vector3(0, 1.5, z), angle: 1, distance: 3, intensity: 10, placementId: "p", mount: new Vector3() });
  const [near] = fadedLights([light(2)], camera, new Vector3(0, 0, 1));
  const [far] = fadedLights([light(14)], camera, new Vector3(0, 0, 1));
  expect(near.intensity).toBe(10);
  expect(far.intensity).toBeLessThan(near.intensity);
  expect(fadedLights([light(2)], camera, new Vector3(0, 0, 1), 0.5)[0].intensity).toBe(5);
  expect(fadedLights([light(2)], camera, new Vector3(0, 0, 1), 0)[0].intensity).toBe(0);
});
