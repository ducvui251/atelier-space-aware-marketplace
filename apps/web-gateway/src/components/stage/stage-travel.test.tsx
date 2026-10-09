import { expect, it } from "vitest";
import type { StageView } from "@/lib/stage/stage-controller";
import { shot } from "@/lib/stage/stage-math";
import { STAGE_ROOMS } from "@/lib/stage/stage-rooms";
import { layerStyles, veilStyle } from "./use-stage-view";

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

it("door at t .5: walls dolly into room 3's door, the light (no photo) in the arch and the full frame", () => {
  const s = shot(STAGE_ROOMS[3].arch, 0.5);
  expect(s.scale).toBeGreaterThan(1.5);
  expect(layerStyles(view({ room: 3, copyRoom: 3, door: { t: 0.5 } }))).toEqual({
    photos: { walls: 3, arch: "light", full: "light" },
    walls: { transform: `translate(0%, ${s.translateYPct}%) scale(${s.scale})`, transformOrigin: "50% 47%", opacity: s.wallOpacity, willChange: MOVING },
    full: { transform: `scale(${s.settle})`, opacity: 1, willChange: MOVING },
    bloom: { transform: `scale(${s.bloomSizePct / 70})`, transformOrigin: "50% 47%", opacity: s.bloom },
  });
});

it("door past the dolly (t .9): the walls are gone, only the light remains", () => {
  expect(layerStyles(view({ room: 3, door: { t: 0.9 } }))?.walls.opacity).toBe(0);
});

it("under the veil room 3 rests (what shows if the failsafe lowers it without a route change)", () => {
  expect(layerStyles(view({ room: 3, copyRoom: 3, veil: true }))).toEqual(resting(3));
});

const OFF_VEIL = { opacity: 0, transition: "opacity 300ms linear", pointerEvents: "none" };
const ON_VEIL = { transition: "none", pointerEvents: "auto" };

it("veil: invisible and click-through at rest and in travel", () => {
  expect(veilStyle(view({ room: 1, copy: "visible" }))).toEqual(OFF_VEIL);
  expect(veilStyle(view({ room: 0, hop: { outer: 0, inner: 1, t: 0.5 } }))).toEqual(OFF_VEIL);
});

it("veil: blocks clicks through the door shot, fading in only over its settle (t .78 -> 1)", () => {
  expect(veilStyle(view({ room: 3, door: { t: 0 } }))).toEqual({ ...ON_VEIL, opacity: 0 });
  expect(veilStyle(view({ room: 3, door: { t: 0.78 } }))).toEqual({ ...ON_VEIL, opacity: 0 });
  expect(veilStyle(view({ room: 3, door: { t: 0.89 } })).opacity).toBeCloseTo(0.5, 9);
  expect(veilStyle(view({ room: 3, door: { t: 0.999 } })).opacity).toBeCloseTo(1, 2);
});

it("veil up: opaque white that blocks clicks, also once the stage is off (the landing route)", () => {
  expect(veilStyle(view({ room: 3, veil: true }))).toEqual({ ...ON_VEIL, opacity: 1 });
  expect(veilStyle(view({ room: null, copyRoom: null, veil: true }))).toEqual({ ...ON_VEIL, opacity: 1 });
});

it("a rush hop is blurred and moves at constant speed, a calm hop is not blurred", () => {
  const rush = layerStyles(view({ room: 0, hop: { outer: 1, inner: 2, t: 0.5, rush: { i: 0, n: 2, p: 0.5 } } }))!;
  const s = shot(STAGE_ROOMS[1].arch, 0.5, { rush: { g: 0.25, n: 2 } }); // hop 0 of 2 at p .5 -> g (0 + .5) / 2
  expect(rush.walls.filter).toBe(`blur(${s.blurPx}px)`);
  expect(rush.full.filter).toBe(`blur(${s.blurPx}px)`);
  expect(rush.walls.transform).toBe(`translate(${s.translateXPct}%, ${s.translateYPct}%) scale(${s.scale})`);
  expect(rush.full.transform).toBe("scale(1)"); // no settle during a rush
  const calm = layerStyles(view({ room: 0, hop: { outer: 1, inner: 2, t: 0.5 } }))!;
  expect(calm.walls.filter).toBeUndefined();
  expect(calm.full.filter).toBeUndefined();
});
