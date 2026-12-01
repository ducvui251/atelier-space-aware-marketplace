import { describe, expect, it } from "vitest";
import { decorationAt } from "./decoration-placement";

describe("floor decoration placement", () => {
  it("stands the chosen prop on the clicked floor point, facing forward", () => {
    expect(decorationAt("bench", "upper", [3.25, -1.5], "decoration-1"))
      .toEqual({ id: "decoration-1", levelId: "upper", kind: "bench", position: [3.25, -1.5], rotationY: 0 });
  });

  it("keeps the prop inside the workspace", () => {
    expect(decorationAt("angel", "ground", [40, -40], "decoration-2").position).toEqual([25, -25]);
  });
});
