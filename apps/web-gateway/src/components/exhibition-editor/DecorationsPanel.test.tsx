import * as React from "react";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { EXHIBITION_DECORATION_KINDS, type ExhibitionSceneDecoration, type ExhibitionSceneLight } from "@atelier/contracts";
import { DECORATION_CATALOG } from "../spatial/exhibition/decoration-catalog";
import { DecorationsPanel } from "./DecorationsPanel";

// The number fields hold a draft. While the tree is walked by hand, their state lives here, kept by element key as React keeps it.
const hooks = vi.hoisted(() => ({ key: null as string | null, cells: new Map<string, unknown>() }));
vi.mock("react", async (original) => {
  const react = await original<typeof React>();
  return {
    ...react,
    useState: (initial: unknown) => {
      const key = hooks.key;
      if (key === null) return react.useState(initial);
      if (!hooks.cells.has(key)) hooks.cells.set(key, initial);
      return [hooks.cells.get(key), (next: unknown) => hooks.cells.set(key, next)];
    },
  };
});

beforeEach(() => { vi.stubGlobal("React", React); hooks.cells.clear(); });

type Props = React.ComponentProps<typeof DecorationsPanel>;
const CARDS = ["Light source", ...EXHIBITION_DECORATION_KINDS.map((kind) => DECORATION_CATALOG[kind].name)];
/** One flag for the light card, then one for each object card. */
const flags = (light: boolean, objects: boolean) => [light, ...EXHIBITION_DECORATION_KINDS.map(() => objects)];
const bench: ExhibitionSceneDecoration = { id: "bench-1", levelId: "ground", kind: "bench", position: [1, 2], rotationY: Math.PI / 2 };
const lamp: ExhibitionSceneLight = { id: "light-1", levelId: "ground", type: "source", position: [0, 2, 0], color: "#ffe0ae", intensity: 18, distance: 10 };

const props = (overrides: Partial<Props> = {}): Props => ({
  levelId: "ground",
  lights: [], onLightsChange: vi.fn(), placingLight: false, onPlacingLightChange: vi.fn(),
  selectedLightId: null, onSelectedLightChange: vi.fn(),
  decorations: [], onDecorationsChange: vi.fn(), placingDecoration: null, onPlacingDecorationChange: vi.fn(),
  selectedDecorationId: null, onSelectedDecorationChange: vi.fn(), decorationTransformMode: "translate", onDecorationTransformModeChange: vi.fn(),
  ...overrides,
});
const render = (overrides: Partial<Props> = {}) => renderToStaticMarkup(<DecorationsPanel {...props(overrides)} />);
const text = (html: string) => html.replace(/<[^>]*>/g, "");
/** The cards are the buttons inside the grid. */
const cards = (html: string) => html.match(/<div class="grid grid-cols-5 gap-1.5">(.*?)<\/div>/)![1].match(/<button.*?<\/button>/g)!;
const disabled = (card: string) => /<button[^>]*\sdisabled=""/.test(card);

type Element = React.ReactElement<{
  children?: React.ReactNode;
  "aria-label"?: string;
  "aria-pressed"?: boolean;
  value?: string | number;
  onBlur: () => void;
  onClick: () => void;
  onChange: (event: { currentTarget: { value: string; valueAsNumber: number } }) => void;
}>;
/** The panel itself holds no state, so its element tree can be walked and its handlers called directly. */
function elements(node: React.ReactNode): Element[] {
  if (Array.isArray(node)) return node.flatMap(elements);
  if (!React.isValidElement(node)) return [];
  const element = node as Element;
  if (typeof element.type !== "function") return [element, ...elements(element.props.children)];
  hooks.key = String(element.key);
  const rendered = (element.type as (props: unknown) => React.ReactNode)(element.props);
  hooks.key = null;
  return [element, ...elements(rendered)];
}
function label(node: React.ReactNode): string {
  if (Array.isArray(node)) return node.map(label).join("");
  if (React.isValidElement(node)) return label((node as Element).props.children);
  return typeof node === "string" || typeof node === "number" ? String(node) : "";
}
const find = (panel: Props, match: (element: Element) => boolean) => elements(DecorationsPanel(panel)).find(match)!;
const button = (panel: Props, name: string) => find(panel, (element) => element.type === "button" && label(element) === name);
const input = (panel: Props, name: string) => find(panel, (element) => element.type === "input" && element.props["aria-label"] === name);
/** What the browser reports for a number field: "" while the text is empty or not yet a number, such as "-". */
const type = (element: Element, value: string) => element.props.onChange({ currentTarget: { value, valueAsNumber: value === "" ? Number.NaN : Number(value) } });

describe("DecorationsPanel", () => {
  it("shows the light and every object as cards in order", () => {
    const html = render();
    expect(cards(html).map(text)).toEqual(CARDS);
    for (const card of cards(html)) expect(card).toContain('aria-pressed="false"');
    expect(cards(html)[0]).toContain('title="Invisible point light, always on"');
    expect(text(html)).toContain("Choose an item, then click to place it: lights go on a wall, objects on the floor. Select a placed item to move it; objects can also be rotated.");
  });

  it("shows the catalog preview of each object, and the file exists", () => {
    const sources = [...render().matchAll(/<img[^>]*src="([^"]+)"/g)].map((match) => match[1]);
    expect(sources).toEqual(EXHIBITION_DECORATION_KINDS.map((kind) => DECORATION_CATALOG[kind].preview));
    for (const kind of EXHIBITION_DECORATION_KINDS) {
      const { preview, file } = DECORATION_CATALOG[kind];
      expect(preview).toBe(`/pre-made-models/decor/${kind}.png`);
      expect(file).toBe(`${kind}.glb`);
      for (const path of [preview, `/pre-made-models/decor/${file}`]) expect(existsSync(fileURLToPath(new URL(`../../../public${path}`, import.meta.url))), path).toBe(true);
    }
    expect(EXHIBITION_DECORATION_KINDS.map((kind) => DECORATION_CATALOG[kind].scale)).toEqual([0.25, 0.7, ...Array(EXHIBITION_DECORATION_KINDS.length - 2).fill(1)]);
    expect(new Set(CARDS).size).toBe(CARDS.length);
  });

  it("limits objects and lights separately", () => {
    const decorations = Array.from({ length: 32 }, (_, index) => ({ ...bench, id: `bench-${index}`, levelId: "upper" }));
    const full = render({ decorations });
    expect(cards(full).map(disabled)).toEqual(flags(false, true));
    expect(full).toContain("Maximum 32 decorations per exhibition.");
    expect(full).not.toContain("Maximum 32 lights");
    const lit = render({ lights: Array.from({ length: 32 }, (_, index) => ({ ...lamp, id: `light-${index}` })) });
    expect(cards(lit).map(disabled)).toEqual(flags(true, false));
    expect(lit).toContain("Maximum 32 lights per exhibition.");
  });

  it("lists only the current level's objects and lights", () => {
    const html = render({
      decorations: [bench, { ...bench, id: "other", levelId: "upper", kind: "angel" }],
      lights: [{ ...lamp, id: "other-light", levelId: "upper" }, lamp],
    });
    expect(text(html)).toContain("Bench 1");
    expect(text(html)).not.toContain("Angel statue 1");
    expect(text(html)).toContain("Light source 1");
    expect(text(html)).not.toContain("Light source 2");
  });

  it("toggles object placement and drops light placement and both selections", () => {
    const panel = props({ placingLight: true });
    button(panel, "Bench").props.onClick();
    expect(panel.onPlacingDecorationChange).toHaveBeenCalledWith("bench");
    expect(panel.onPlacingLightChange).toHaveBeenCalledWith(false);
    expect(panel.onSelectedLightChange).toHaveBeenCalledWith(null);
    expect(panel.onSelectedDecorationChange).toHaveBeenCalledWith(null);
    const placing = props({ placingDecoration: "bench" });
    expect(button(placing, "Bench").props["aria-pressed"]).toBe(true);
    button(placing, "Bench").props.onClick();
    expect(placing.onPlacingDecorationChange).toHaveBeenCalledWith(null);
  });

  it("toggles light placement and drops object placement and both selections", () => {
    const panel = props({ placingDecoration: "bench" });
    button(panel, "Light source").props.onClick();
    expect(panel.onPlacingLightChange).toHaveBeenCalledWith(true);
    expect(panel.onPlacingDecorationChange).toHaveBeenCalledWith(null);
    expect(panel.onSelectedLightChange).toHaveBeenCalledWith(null);
    expect(panel.onSelectedDecorationChange).toHaveBeenCalledWith(null);
  });

  it("keeps one selection at a time", () => {
    const panel = props({ decorations: [bench], lights: [lamp] });
    button(panel, "Bench 1").props.onClick();
    expect(panel.onSelectedDecorationChange).toHaveBeenLastCalledWith("bench-1");
    expect(panel.onSelectedLightChange).toHaveBeenLastCalledWith(null);
    expect(panel.onPlacingDecorationChange).toHaveBeenLastCalledWith(null);
    button(panel, "Light source 1").props.onClick();
    expect(panel.onSelectedLightChange).toHaveBeenLastCalledWith("light-1");
    expect(panel.onSelectedDecorationChange).toHaveBeenLastCalledWith(null);
    expect(panel.onPlacingLightChange).toHaveBeenLastCalledWith(false);
  });

  it("removes an object and clears its selection", () => {
    const other: ExhibitionSceneDecoration = { ...bench, id: "plant", kind: "monstera", levelId: "upper" };
    const panel = props({ decorations: [bench, other], selectedDecorationId: "bench-1" });
    button(panel, "Remove").props.onClick();
    expect(panel.onDecorationsChange).toHaveBeenCalledWith([other]);
    expect(panel.onSelectedDecorationChange).toHaveBeenCalledWith(null);
  });

  it("offers move, rotate and exact values only for the selected object", () => {
    expect(render({ decorations: [bench] })).not.toContain("Rotation (°)");
    const html = render({ decorations: [bench], selectedDecorationId: "bench-1" });
    expect(text(html)).toContain("Bench 1 (selected)");
    expect(html).toContain('value="90"');
    const panel = props({ decorations: [bench], selectedDecorationId: "bench-1" });
    button(panel, "Rotate (E)").props.onClick();
    expect(panel.onDecorationTransformModeChange).toHaveBeenCalledWith("rotate");
    type(input(panel, "X (m)"), "40");
    expect(panel.onDecorationsChange).toHaveBeenLastCalledWith([{ ...bench, position: [25, 2] }]);
    type(input(panel, "Z (m)"), "-40");
    expect(panel.onDecorationsChange).toHaveBeenLastCalledWith([{ ...bench, position: [1, -25] }]);
    type(input(panel, "Rotation (°)"), "180");
    expect(panel.onDecorationsChange).toHaveBeenLastCalledWith([{ ...bench, rotationY: Math.PI }]);
    vi.mocked(panel.onDecorationsChange).mockClear();
    type(input(panel, "X (m)"), "");
    expect(panel.onDecorationsChange).not.toHaveBeenCalled();
  });

  it.each(["X (m)", "Z (m)", "Rotation (°)"])("keeps a half-typed value in %s until the field is left", (name) => {
    const panel = props({ decorations: [bench], selectedDecorationId: "bench-1" });
    const stored = input(panel, name).props.value;
    type(input(panel, name), "");
    expect(input(panel, name).props.value).toBe("");
    expect(panel.onDecorationsChange).not.toHaveBeenCalled();
    type(input(panel, name), "-3");
    expect(input(panel, name).props.value).toBe("-3");
    expect(panel.onDecorationsChange).toHaveBeenCalledTimes(1);
    input(panel, name).props.onBlur();
    expect(input(panel, name).props.value).toBe(stored);
  });

  it.each(["X (m)", "Height (m)", "Z (m)"])("keeps a half-typed value in the light field %s until it is left", (name) => {
    const panel = props({ lights: [lamp] });
    const stored = input(panel, name).props.value;
    type(input(panel, name), "");
    expect(input(panel, name).props.value).toBe("");
    expect(panel.onLightsChange).not.toHaveBeenCalled();
    input(panel, name).props.onBlur();
    expect(input(panel, name).props.value).toBe(stored);
  });

  it("clamps light positions to the room limits", () => {
    const panel = props({ lights: [lamp] });
    type(input(panel, "X (m)"), "-40");
    expect(panel.onLightsChange).toHaveBeenLastCalledWith([{ ...lamp, position: [-25, 2, 0] }]);
    type(input(panel, "Height (m)"), "-1");
    expect(panel.onLightsChange).toHaveBeenLastCalledWith([{ ...lamp, position: [0, 0, 0] }]);
  });

  it("never carries a half-typed value over to another item", () => {
    const decorations: ExhibitionSceneDecoration[] = [bench, { ...bench, id: "bench-2", position: [7, 8] }];
    type(input(props({ decorations, selectedDecorationId: "bench-1" }), "X (m)"), "");
    expect(input(props({ decorations, selectedDecorationId: "bench-2" }), "X (m)").props.value).toBe(7);
    const lights: ExhibitionSceneLight[] = [lamp, { ...lamp, id: "light-2", position: [3, 2, 0] }];
    type(input(props({ lights }), "X (m)"), "");
    expect(input(props({ lights: [lights[1]] }), "X (m)").props.value).toBe(3);
  });

  it("shows object positions to two decimals", () => {
    const panel = props({ decorations: [{ ...bench, position: [1.23456789, -2.0000001] }], selectedDecorationId: "bench-1" });
    expect(input(panel, "X (m)").props.value).toBe(1.23);
    expect(input(panel, "Z (m)").props.value).toBe(-2);
  });
});
