import { expect, it, vi } from "vitest";
import * as React from "react";

const renderer = vi.hoisted(() => vi.fn());
vi.mock("three", () => ({ WebGLRenderer: class { constructor(options: unknown) { renderer(options); } } }));
vi.mock("react", async (original) => ({
  ...await original<typeof import("react")>(),
  useState: (value: unknown) => [value, vi.fn()],
  useEffect: vi.fn(),
}));
vi.mock("@react-three/fiber", () => ({ Canvas: () => null }));
import { SpatialCanvas } from "./SpatialCanvas";

it("handles blocked contexts before constructing Three and uses reduced graphics settings", () => {
  vi.stubGlobal("React", React);
  const canvas = SpatialCanvas({ children: null }).props.children;
  const getContext = vi.fn(() => null);
  expect(() => canvas.props.gl({ canvas: { getContext } })).toThrow("WebGL context unavailable");
  expect(renderer).not.toHaveBeenCalled();
  const context = {};
  canvas.props.gl({ canvas: { getContext: () => context } });
  expect(renderer).toHaveBeenCalledWith(expect.objectContaining({ context, antialias: false, powerPreference: "low-power" }));
  expect(canvas.props.dpr).toEqual([1, 2]); // the display's pixel ratio, capped at 2, so Retina screens are not stretched and soft
  vi.unstubAllGlobals();
});
