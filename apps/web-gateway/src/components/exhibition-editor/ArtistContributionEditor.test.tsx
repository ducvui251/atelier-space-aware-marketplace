import * as React from "react";
import { beforeEach, expect, it, vi } from "vitest";
import { EXHIBITION_BUILDER_ROOM_TEMPLATE_ID, type Exhibition } from "@atelier/contracts";

// There is no DOM here, so the component is called as a function with hook state kept between calls. That lets a test
// select a placed work while the room is open and then publish the room, so "disabled" is caused by the status and not
// by there being nothing to save.
const mocks = vi.hoisted(() => ({
  apiFetch: vi.fn(),
  state: [] as unknown[],
  refs: [] as { current: unknown }[],
  cursor: { state: 0, ref: 0 },
  status: "artists",
}));
vi.mock("react", async (original) => ({
  ...await original<typeof import("react")>(),
  useState: (initial: unknown) => {
    const index = mocks.cursor.state++;
    if (!(index in mocks.state)) mocks.state[index] = typeof initial === "function" ? (initial as () => unknown)() : initial;
    return [mocks.state[index], (next: unknown) => { mocks.state[index] = next; }];
  },
  useRef: (initial: unknown) => (mocks.refs[mocks.cursor.ref++] ??= { current: initial }),
  useMemo: (factory: () => unknown) => factory(),
  useEffect: () => undefined,
}));
vi.mock("next/link", () => ({ default: "a" }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("@react-three/drei", () => ({ useProgress: Object.assign((select: (state: unknown) => unknown) => select({ active: false, errors: [] }), { getState: () => ({ errors: [] }) }) }));
vi.mock("@/components/ui/button", () => ({ Button: "button" }));
vi.mock("@/lib/client/api", () => ({ apiFetch: mocks.apiFetch }));
vi.mock("@/lib/client/hooks", () => ({
  useAuth: () => ({ currentUser: { role: "artist", artistId: "a" } }),
  useApiResource: () => ({ data: { items: [{ id: "work-1", artistId: "a", verificationStatus: "verified", title: "My work", style: [], widthCm: 50, heightCm: 40, imageUrl: "/work.png" }] }, loading: false }),
}));
vi.mock("../exhibitions/use-live-exhibition", () => ({
  useLiveExhibition: () => {
    const placement = { id: "placement-1", artworkId: "work-1", contributorId: "a", wallId: "slot-1", positionX: 0, positionY: 1, positionZ: 0, rotationY: 0, scale: 1 };
    return { connection: "live", synchronized: true, snapshot: { status: mocks.status, placements: [placement], placedArtworks: [{ placement, artwork: { widthCm: 50, heightCm: 40, imageUrl: "/work.png" } }] } };
  },
}));
vi.mock("./ExhibitionEditorViewport", () => ({ ExhibitionEditorViewport: "editor-viewport" }));
vi.mock("../spatial/ArtworkMesh", () => ({ ArtworkMesh: "artwork-mesh" }));
vi.mock("../spatial/GalleryPanelGeometry", () => ({ GalleryPanelGeometry: "panel-geometry" }));
vi.mock("../spatial/exhibition/ExhibitionLoading", () => ({ ExhibitionLoading: "exhibition-loading", SceneReady: "scene-ready" }));

import { ArtistContributionEditor } from "./ArtistContributionEditor";
import { createDefaultScene } from "./editor-state";

type Element = { type: unknown; props: Record<string, unknown> };

/** Every element in the tree, including those passed through props (viewport, sceneContent). */
function elements(node: unknown): Element[] {
  if (Array.isArray(node)) return node.flatMap(elements);
  if (!React.isValidElement(node)) return [];
  const element = node as unknown as Element;
  return [element, ...Object.values(element.props).flatMap(elements)];
}

const exhibition = { id: "room-1", title: "Private room", type: "private", status: "artists", creatorId: "host", roomTemplateId: EXHIBITION_BUILDER_ROOM_TEMPLATE_ID, scene: createDefaultScene() } as unknown as Exhibition;

function render() {
  mocks.cursor.state = 0;
  mocks.cursor.ref = 0;
  const all = elements(ArtistContributionEditor({ exhibition }));
  const button = (label: string) => all.find((element) => element.type === "button" && element.props.children === label);
  return {
    save: button("Save placement")!,
    withdraw: button("Withdraw my artwork"),
    ownWork: all.find((element) => element.type === "artwork-mesh" && element.props.imageUrl === "/work.png")!,
    closed: all.some((element) => element.props.children === "Artist contributions are closed."),
  };
}

/** Selects the artist's placed work while the room is still open, which fills the draft Save needs. */
function selectOwnWork() {
  (render().ownWork.props.onSelect as () => void)();
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal("React", React);
  mocks.state.length = 0;
  mocks.refs.length = 0;
  mocks.status = "artists";
});

it("TC43: while the room is open to artists, a selected work can be saved and withdrawn", async () => {
  // Control for the published case: here the same clicks do send requests.
  const dispatchEvent = vi.fn();
  vi.stubGlobal("window", { dispatchEvent });
  mocks.apiFetch.mockResolvedValue({});
  const sent = () => mocks.apiFetch.mock.calls.map(([url, options]) => [url, options.method, JSON.parse(options.body)]);
  selectOwnWork();
  const view = render();
  expect(view.save.props.disabled).toBe(false);
  expect(view.withdraw!.props.disabled).toBe(false);
  expect(view.closed).toBe(false);
  (view.save.props.onClick as () => void)();
  await vi.waitFor(() => expect(dispatchEvent).toHaveBeenCalledTimes(1));
  selectOwnWork();
  (render().withdraw!.props.onClick as () => void)();
  await vi.waitFor(() => expect(dispatchEvent).toHaveBeenCalledTimes(2));
  expect(sent()).toEqual([
    ["/api/exhibitions/room-1/contributions", "POST", { action: "place", artworkId: "work-1", slotId: "slot-1", placementId: "placement-1" }],
    ["/api/exhibitions/room-1/contributions", "POST", { action: "withdraw", placementId: "placement-1" }],
  ]);
});

it("TC43: a placed own work is selectable only while the room is open to artists", () => {
  // Nothing is selected, so the mesh found is the placed work itself and not the draft preview.
  const open = render().ownWork;
  expect(open.props.selected).toBe(false);
  expect(open.props.onSelect).toBeTypeOf("function");
  mocks.status = "published";
  const published = render().ownWork;
  expect(published.props.selected).toBe(false);
  expect(published.props.onSelect).toBeUndefined();
});

it("TC43: once the room is published, contributions are closed and Save placement is disabled", () => {
  selectOwnWork();
  mocks.status = "published";
  const view = render();
  expect(view.closed).toBe(true);
  expect(view.save.props.disabled).toBe(true);
  expect(view.withdraw!.props.disabled).toBe(true);
  (view.save.props.onClick as () => void)();
  (view.withdraw!.props.onClick as () => void)();
  expect(mocks.apiFetch).not.toHaveBeenCalled();
});
