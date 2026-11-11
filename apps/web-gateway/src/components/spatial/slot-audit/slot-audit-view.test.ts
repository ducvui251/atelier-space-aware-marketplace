import { describe, expect, it } from "vitest";
import { slotAuditView } from "./slot-audit-view";

const slot = { center: [0, 1.5, 0] as const, width: 1, height: 1, normal: [0, 1] as const };

describe("slotAuditView", () => {
  it("frames the slot head-on from in front of its wall, clipping everything nearer than 0.6 m to it", () => {
    const view = slotAuditView(slot, "front", 50, 1);
    expect(view.viewHeightMeters).toBeCloseTo(1.6, 6);
    expect(view.target).toEqual([0, 1.5, 0]);
    expect(view.position[0]).toBeCloseTo(0, 4);
    expect(view.position[1]).toBeCloseTo(1.5, 4);
    expect(view.position[2]).toBeCloseTo(1.7156, 4);
    expect(view.near).toBeCloseTo(1.1156, 4);
  });

  it("widens the view for a slot wider than the canvas aspect allows", () => {
    expect(slotAuditView({ ...slot, width: 3 }, "front", 50, 1.5).viewHeightMeters).toBeCloseTo(3.2, 6);
  });

  it("looks at the slot from the same distance but 35 degrees off its normal for the oblique view", () => {
    const front = slotAuditView(slot, "front", 50, 1);
    const oblique = slotAuditView(slot, "oblique", 50, 1);
    const offset = oblique.position.map((value, axis) => value - oblique.target[axis]!);
    const distance = Math.hypot(...offset);
    expect(distance).toBeCloseTo(1.7156, 4);
    expect(offset[1]).toBeCloseTo(0, 6);
    const angle = Math.acos((offset[0]! * slot.normal[0] + offset[2]! * slot.normal[1]) / distance) * 180 / Math.PI;
    expect(angle).toBeCloseTo(35, 4);
    expect(oblique.near).toBeCloseTo(front.near, 6);
    expect(oblique.viewHeightMeters).toBeCloseTo(front.viewHeightMeters, 6);
  });

  it("never puts the near plane closer than 5 cm", () => {
    expect(slotAuditView({ ...slot, width: 0.1, height: 0.1 }, "front", 50, 1).near).toBe(0.05);
  });
});
