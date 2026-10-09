import { expect, it } from "vitest";
import type { StageView } from "@/lib/stage/stage-controller";
import { shot } from "@/lib/stage/stage-math";
import { STAGE_ROOMS } from "@/lib/stage/stage-rooms";
import { layerStyles } from "./use-stage-view";

const view = (v: Partial<StageView>): StageView => ({ room: 0, hop: null, crossfade: null, copy: "hidden", copyRoom: 0, door: null, veil: false, ...v });
const MOVING = "transform, opacity";

// Idle and the exit wait look the same: the room at rest, bFull holding the same still under W.
const resting = (room: number) => ({
  photos: { walls: room, arch: null, full: room },
  walls: { transform: "none", opacity: 1, willChange: "auto" },
  full: { transform: "none", opacity: 1, willChange: "auto" },
  bloom: { transform: "none", opacity: 0 },
});

it("idle room 1: walls at identity, nothing in the arch, bFull keeps room 1 under the walls", () => {
  expect(layerStyles(view({ room: 1, copy: "visible", copyRoom: 1 }))).toEqual(resting(1));
});

it("exit wait (copy leaving, no hop yet): the origin room at rest", () => {
  expect(layerStyles(view({ room: 2, copy: "hidden", copyRoom: 2 }))).toEqual(resting(2));
});

it("hop 0 -> 1 at t .5: walls dolly by shot(room 0 arch), room 1 through the arch and full frame", () => {
  const s = shot(STAGE_ROOMS[0].arch, 0.5);
  expect(s.scale).toBeGreaterThan(1.5); // mid-dolly, not a trivial identity
  expect(layerStyles(view({ room: 0, hop: { outer: 0, inner: 1, t: 0.5 } }))).toEqual({
    photos: { walls: 0, arch: 1, full: 1 },
    // Home's arch is centred (cx .5): no horizontal travel, only up by (.5 - .445) * 100 * z
    walls: { transform: `translate(0%, ${s.translateYPct}%) scale(${s.scale})`, transformOrigin: "50% 44.5%", opacity: s.wallOpacity, willChange: MOVING },
    full: { transform: `scale(${s.settle})`, opacity: 1, willChange: MOVING },
    bloom: { transform: `scale(${s.bloomSizePct / 70})`, transformOrigin: "50% 44.5%", opacity: s.bloom },
  });
});

it("hop in its dissolve phase (t .7): walls part-way transparent, bloom still lit", () => {
  const s = shot(STAGE_ROOMS[0].arch, 0.7);
  const l = layerStyles(view({ room: 0, hop: { outer: 0, inner: 1, t: 0.7 } }));
  expect(l?.walls.opacity).toBe(s.wallOpacity);
  expect(s.wallOpacity).toBeGreaterThan(0);
  expect(s.wallOpacity).toBeLessThan(1);
  expect(l?.bloom.opacity).toBe(s.bloom);
  expect(s.bloom).toBeGreaterThan(0);
});

it("reverse hop {outer 2, inner 3, t .25} uses room 2's arch, not room 3's", () => {
  const s = shot(STAGE_ROOMS[2].arch, 0.25);
  expect(s.scale).not.toBe(shot(STAGE_ROOMS[3].arch, 0.25).scale);
  const l = layerStyles(view({ room: 3, hop: { outer: 2, inner: 3, t: 0.25 } }));
  expect(l?.photos).toEqual({ walls: 2, arch: 3, full: 3 }); // room 3 through the arch and full frame
  expect(l?.walls).toEqual({ transform: `translate(0%, ${s.translateYPct}%) scale(${s.scale})`, transformOrigin: "50% 47%", opacity: 1, willChange: MOVING });
  expect(l?.full).toEqual({ transform: `scale(${s.settle})`, opacity: 1, willChange: MOVING });
});

it("cross-fade 0 -> 3 at t .25: walls at .75 over room 3 at .25, no transform, no arch view", () => {
  expect(layerStyles(view({ room: 0, crossfade: { from: 0, to: 3, t: 0.25 } }))).toEqual({
    photos: { walls: 0, arch: null, full: 3 },
    walls: { transform: "none", opacity: 0.75, willChange: MOVING },
    full: { transform: "none", opacity: 0.25, willChange: MOVING },
    bloom: { transform: "none", opacity: 0 },
  });
});

it("stage off (room null): nothing to draw", () => {
  expect(layerStyles(view({ room: null, copyRoom: null }))).toBeNull();
});
