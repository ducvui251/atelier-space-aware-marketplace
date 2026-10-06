import { describe, expect, it } from "vitest";
import { availabilityLabel, canSelectWork, clampPitch, countFatalLoadErrors, dragLook, fitWithin, hintText, initialYaw, isClickDelta, loadingMessage, moveWithWalls, resolveWalkTarget, stepToward, viewSpot, walkBoundsFromSurfaces } from "./viewer-input";

const PITCH_LIMIT = (70 * Math.PI) / 180;

describe("walkBoundsFromSurfaces", () => {
  // The VR Modern Gallery room's wall faces (centred frame).
  const vr = [
    { center: [-5.56, 0] as [number, number], axis: "z" as const },
    { center: [5.3, 0] as [number, number], axis: "z" as const },
    { center: [-0.13, -12.41] as [number, number], axis: "x" as const },
    { center: [-0.13, 12.41] as [number, number], axis: "x" as const },
  ];

  it("keeps the visitor's radius inside the real wall faces, not the model's outer box", () => {
    const bounds = walkBoundsFromSurfaces(vr, 0.35);
    expect(bounds?.minX).toBeCloseTo(-5.21);
    expect(bounds?.maxX).toBeCloseTo(4.95);
    expect(bounds?.minZ).toBeCloseTo(-12.06);
    expect(bounds?.maxZ).toBeCloseTo(12.06);
  });

  it("has no bounds when the room does not enclose both axes", () => {
    expect(walkBoundsFromSurfaces(undefined, 0.35)).toBeNull();
    expect(walkBoundsFromSurfaces(vr.slice(0, 2), 0.35)).toBeNull();
  });
});

describe("moveWithWalls", () => {
  const wall = [{ start: [-5, 1] as [number, number], end: [5, 1] as [number, number], thickness: 0.15 }];

  it("moves freely when nothing is in the way", () => {
    expect(moveWithWalls({ x: 0, z: 0 }, { dx: 0.5, dz: -0.5 }, wall, 0.35)).toEqual({ x: 0.5, z: -0.5 });
  });

  it("will not step into a wall", () => {
    const result = moveWithWalls({ x: 0, z: 0.5 }, { dx: 0, dz: 0.5 }, wall, 0.35);
    expect(result.z).toBe(0.5);
  });

  it("slides along a wall instead of stopping dead", () => {
    const result = moveWithWalls({ x: 0, z: 0.5 }, { dx: 0.5, dz: 0.5 }, wall, 0.35);
    expect(result.x).toBeCloseTo(0.5);
    expect(result.z).toBe(0.5);
  });

  it("lets a visitor who is already too close step away", () => {
    expect(moveWithWalls({ x: 0, z: 0.7 }, { dx: 0, dz: -0.1 }, wall, 0.35).z).toBeCloseTo(0.6);
  });

  it("can walk around the end of a wall", () => {
    expect(moveWithWalls({ x: 5.6, z: 0.5 }, { dx: 0, dz: 1 }, wall, 0.35)).toEqual({ x: 5.6, z: 1.5 });
  });
});

describe("canSelectWork", () => {
  it("allows a pick unless paused, and in immersive mode only once the mouse is captured", () => {
    expect(canSelectWork({ paused: false, immersive: false, locked: false })).toBe(true);
    expect(canSelectWork({ paused: true, immersive: false, locked: false })).toBe(false);
    expect(canSelectWork({ paused: false, immersive: true, locked: false })).toBe(false); // the click that captures the mouse
    expect(canSelectWork({ paused: false, immersive: true, locked: true })).toBe(true);
  });
});

describe("isClickDelta", () => {
  it("treats a press-to-release movement under 4 px as a click (R3F event.delta)", () => {
    expect(isClickDelta(3.9)).toBe(true);
    expect(isClickDelta(4)).toBe(false);
  });
});

describe("dragLook", () => {
  it("turns right when dragging right and looks down when dragging down, 0.004 rad per px (positive yaw is a left turn)", () => {
    expect(dragLook({ yaw: 0, pitch: 0 }, 100, 0).yaw).toBeCloseTo(-0.4);
    expect(dragLook({ yaw: 0, pitch: 0 }, -100, 0).yaw).toBeCloseTo(0.4);
    expect(dragLook({ yaw: 0, pitch: 0 }, 0, 100).pitch).toBeCloseTo(-0.4);
  });

  it("never looks past 70 degrees", () => {
    expect(dragLook({ yaw: 0, pitch: 1 }, 0, -1000).pitch).toBe(PITCH_LIMIT);
  });
});

describe("clampPitch", () => {
  it("limits looking up and down to 70 degrees", () => {
    expect(clampPitch(2)).toBe(PITCH_LIMIT);
    expect(clampPitch(-2)).toBe(-PITCH_LIMIT);
    expect(clampPitch(0.3)).toBe(0.3);
  });
});

describe("resolveWalkTarget", () => {
  const limits = { bounds: { minX: -5, maxX: 5, minZ: -5, maxZ: 5 }, walls: [] as { start: [number, number]; end: [number, number] }[] };

  it("clamps a target outside the room to the bounds", () => {
    expect(resolveWalkTarget({ x: 0, z: 0 }, { x: 20, z: 20 }, limits)).toEqual({ x: 5, z: 5 });
  });

  it("clamps to a room that is not centred on the origin", () => {
    const offCentre = { ...limits, bounds: { minX: -5.2, maxX: 4.9, minZ: -12, maxZ: 12 } };
    expect(resolveWalkTarget({ x: 0, z: 0 }, { x: -20, z: 20 }, offCentre)).toEqual({ x: -5.2, z: 12 });
  });

  it("returns an open-floor target unchanged", () => {
    expect(resolveWalkTarget({ x: 0, z: 0 }, { x: 2, z: 3 }, limits)).toEqual({ x: 2, z: 3 });
  });

  it("stops just short of a wall in the way", () => {
    const walled = { ...limits, walls: [{ start: [-1, 1] as [number, number], end: [1, 1] as [number, number] }] };
    const result = resolveWalkTarget({ x: 0, z: 0 }, { x: 0, z: 3 }, walled);
    expect(result.x).toBeCloseTo(0);
    expect(result.z).toBeLessThan(1);
    expect(result.z).toBeGreaterThan(0.85);
  });

  it("keeps the visitor's radius plus half the wall thickness clear of the wall, straight on", () => {
    const thick = { ...limits, radius: 0.35, walls: [{ start: [-5, 1] as [number, number], end: [5, 1] as [number, number], thickness: 0.15 }] };
    const result = resolveWalkTarget({ x: 0, z: 0 }, { x: 0, z: 3 }, thick);
    expect(result.z).toBeCloseTo(1 - 0.35 - 0.075, 2);
  });

  it("keeps the same distance from the wall when approaching at an angle", () => {
    const thick = { ...limits, radius: 0.35, walls: [{ start: [-5, 1] as [number, number], end: [5, 1] as [number, number], thickness: 0.15 }] };
    const result = resolveWalkTarget({ x: 0, z: 0 }, { x: 3, z: 3 }, thick);
    expect(result.z).toBeCloseTo(1 - 0.35 - 0.075, 2);
    expect(result.x).toBeCloseTo(result.z, 2); // still on the 45 degree path
  });

  it("never walks backwards when the wall is right at the start", () => {
    const walled = { ...limits, walls: [{ start: [-1, 0.05] as [number, number], end: [1, 0.05] as [number, number] }] };
    const result = resolveWalkTarget({ x: 0, z: 0 }, { x: 0, z: 3 }, walled);
    expect(result.z).toBeGreaterThanOrEqual(0);
    expect(result.z).toBeLessThan(0.05);
  });
});

describe("stepToward", () => {
  it("moves by the step when the target is further away", () => {
    const step = stepToward({ x: 0, z: 0 }, { x: 2, z: 0 }, 0.5);
    expect(step.x).toBeCloseTo(0.5);
    expect(step.z).toBeCloseTo(0);
    expect(step.arrived).toBe(false);
  });

  it("lands on the target and reports arrival when the step overshoots", () => {
    expect(stepToward({ x: 0, z: 0 }, { x: 2, z: 0 }, 5)).toEqual({ x: 2, z: 0, arrived: true });
  });

  it("has already arrived when there is no distance to cover", () => {
    expect(stepToward({ x: 1, z: 1 }, { x: 1, z: 1 }, 0.5)).toEqual({ x: 1, z: 1, arrived: true });
  });
});

describe("viewSpot", () => {
  it("stands 1.8 m in front of a work on the +x wall, facing it", () => {
    const spot = viewSpot({ x: 2, z: 0, rotationYDeg: 90 });
    expect(spot.x).toBeCloseTo(3.8);
    expect(spot.z).toBeCloseTo(0);
    expect(spot.yaw).toBeCloseTo(Math.PI / 2);
  });

  it("stands in front of a work whose face points to +z", () => {
    const spot = viewSpot({ x: 0, z: -5, rotationYDeg: 0 });
    expect(spot.x).toBeCloseTo(0);
    expect(spot.z).toBeCloseTo(-3.2);
    expect(spot.yaw).toBeCloseTo(0);
  });
});

describe("initialYaw", () => {
  it("faces a work straight ahead (-z) with yaw 0", () => {
    expect(initialYaw({ x: 0, z: 2.5 }, [{ x: 0, z: -5 }])).toBeCloseTo(0);
  });

  it("turns to the left (-x) with yaw pi/2", () => {
    expect(initialYaw({ x: 0, z: 2.5 }, [{ x: -5, z: 2.5 }])).toBeCloseTo(Math.PI / 2);
  });

  it("has no opinion with no works", () => {
    expect(initialYaw({ x: 0, z: 2.5 }, [])).toBeUndefined();
  });

  it("has no opinion when the works are centred on the viewer", () => {
    expect(initialYaw({ x: 0, z: 2.5 }, [{ x: 0.2, z: 2.5 }])).toBeUndefined();
  });
});

describe("hintText", () => {
  it("explains how to capture and release the mouse in immersive mode", () => {
    expect(hintText(false, true)).toBe("Click to capture the mouse · Esc to release");
  });

  it("speaks touch for coarse pointers", () => {
    expect(hintText(true)).toBe("Drag to look · Tap the floor to move · Tap a work to read about it");
  });

  it("speaks mouse for fine pointers", () => {
    expect(hintText(false)).toBe("Drag to look · Click the floor to move · W A S D also work");
  });
});

describe("fitWithin", () => {
  it("fits a wide image inside the box without stretching it", () => {
    expect(fitWithin({ w: 1, h: 1 }, 2)).toEqual({ w: 1, h: 0.5 });
  });

  it("fits a tall image inside the box without stretching it", () => {
    expect(fitWithin({ w: 1, h: 1 }, 0.5)).toEqual({ w: 0.5, h: 1 });
  });

  it("keeps a box that already has the image's shape", () => {
    expect(fitWithin({ w: 2, h: 1 }, 2)).toEqual({ w: 2, h: 1 });
  });

  it("keeps the box when the image's shape is unknown or unusable", () => {
    for (const aspect of [0, -1, Number.NaN, Number.POSITIVE_INFINITY]) expect(fitWithin({ w: 2, h: 1 }, aspect)).toEqual({ w: 2, h: 1 });
  });
});

describe("countFatalLoadErrors", () => {
  it("ignores a failed artwork photo, which hangs as a plain colour panel instead", () => {
    expect(countFatalLoadErrors(["/_next/image?url=https%3A%2F%2Fimages.unsplash.com%2Fx&w=1080&q=85", "/img/art-01.jpg"])).toBe(0);
  });

  it("counts a failed room model or other asset", () => {
    expect(countFatalLoadErrors(["/pre-made-models/vr_modern_gallery_room.glb", "/_next/image?url=a&w=1080&q=85", "/pre-made-models/decor/bench.glb"])).toBe(2);
  });
});

describe("loadingMessage", () => {
  const base = { failed: false, complete: false, active: false, loaded: 0, total: 0 };

  it("reports failure first, then completion", () => {
    expect(loadingMessage({ ...base, failed: true, complete: true })).toBe("Some exhibition assets could not load.");
    expect(loadingMessage({ ...base, complete: true })).toBe("Your exhibition is ready");
  });

  it("counts files while assets are downloading", () => {
    expect(loadingMessage({ ...base, active: true, loaded: 3, total: 12 })).toBe("Loading 3 of 12 files…");
  });

  it("falls back to a generic line before any count is known", () => {
    expect(loadingMessage({ ...base, active: true })).toBe("Bringing the space and artwork into focus…");
    expect(loadingMessage(base)).toBe("Preparing your first view…");
  });
});

describe("availabilityLabel", () => {
  it("shows no badge for available works and distinguishes reserved from sold", () => {
    expect(availabilityLabel("available")).toBeNull();
    expect(availabilityLabel("reserved")).toBe("Reserved");
    expect(availabilityLabel("sold")).toBe("Sold");
  });
});
