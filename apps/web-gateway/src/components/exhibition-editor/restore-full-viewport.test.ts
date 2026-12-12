import * as React from "react";
import { expect, it, vi } from "vitest";
import { FullViewport } from "./ExhibitionEditorViewport";

const gl = { setViewport: vi.fn(), setScissor: vi.fn(), setScissorTest: vi.fn() };
vi.mock("react", async (original) => ({ ...await original<typeof React>(), useEffect: (effect: () => void) => effect() }));
vi.mock("@react-three/fiber", async (original) => ({
  ...await original<object>(),
  useThree: (select: (state: unknown) => unknown) => select({ gl, size: { width: 1010, height: 746 } }),
}));

// drei's <View> leaves the renderer's viewport at its own rectangle when it unmounts, so without
// this the editor keeps drawing into the closed "Point view" box.
it("gives the whole canvas back to the main view", () => {
  FullViewport();
  expect(gl.setViewport).toHaveBeenCalledWith(0, 0, 1010, 746);
  expect(gl.setScissor).toHaveBeenCalledWith(0, 0, 1010, 746);
  expect(gl.setScissorTest).toHaveBeenCalledWith(false);
});
