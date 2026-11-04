import assert from "node:assert/strict";
import test from "node:test";
import { assignToSlots, planAiExhibitions, slotScale } from "../src/application/ai-room.ts";

const work = (id, extra = {}) => ({ id, artistId: `artist-${id}`, widthCm: 100, heightCm: 100, ...extra });
const slot = (id, extra = {}) => ({ id, width: 1, height: 1, center: [0, 1.5, 0], normal: [0, 0, 1], wallId: "w", ...extra });
const room = (id, over = {}) => ({ id, contentKind: "ai", fillMode: "auto", status: "published", slots: [slot("s1"), slot("s2"), slot("s3")], placements: [], ...over });
const place = (id, artworkId, slotId) => ({ id, artworkId, slotId });
const input = (over = {}) => {
  const hangable = over.hangable ?? [work("a"), work("b"), work("c")];
  return {
    allAiIds: new Set(over.allAiIds ?? hangable.map((w) => w.id)),
    hangable: new Map(hangable.map((w) => [w.id, w])),
    autoHangable: over.autoHangable ?? hangable,
    exhibitions: over.exhibitions ?? [room("r1")],
  };
};

test("fills the free slots of an auto AI exhibition, oldest work first", () => {
  const plan = planAiExhibitions(input({ hangable: [work("a"), work("b")], exhibitions: [room("r1")] }));
  assert.deepEqual(plan.additions.map((a) => [a.exhibitionId, a.slot.id, a.work.id]), [["r1", "s1", "a"], ["r1", "s2", "b"]]);
  assert.deepEqual(plan.removals, []);
  assert.deepEqual(plan.leftover, []);
});

test("leaves works that find no slot as leftovers and spills into the next room", () => {
  const rooms = [room("r1", { slots: [slot("s1")] }), room("r2", { slots: [slot("s1"), slot("s2")] })];
  const plan = planAiExhibitions(input({ hangable: [work("a"), work("b"), work("c"), work("d")], exhibitions: rooms }));
  assert.deepEqual(plan.additions.map((a) => [a.exhibitionId, a.work.id]), [["r1", "a"], ["r2", "b"], ["r2", "c"]]);
  assert.deepEqual(plan.leftover.map((w) => w.id), ["d"]);
});

test("is idempotent: a second plan over the result changes nothing", () => {
  const first = planAiExhibitions(input({ exhibitions: [room("r1")] }));
  const placed = room("r1", { placements: first.additions.map((a, i) => place(`p${i}`, a.work.id, a.slot.id)) });
  const second = planAiExhibitions(input({ exhibitions: [placed] }));
  assert.deepEqual(second.additions, []);
  assert.deepEqual(second.removals, []);
  assert.deepEqual(second.leftover, []);
});

test("does not hang a work twice across auto rooms", () => {
  const rooms = [room("r1", { placements: [place("p1", "a", "s1")] }), room("r2")];
  const plan = planAiExhibitions(input({ hangable: [work("a"), work("b")], exhibitions: rooms }));
  assert.deepEqual(plan.additions.map((a) => [a.exhibitionId, a.work.id]), [["r1", "b"]]);
});

test("removes a work that is no longer hangable and refills its slot", () => {
  const rooms = [room("r1", { placements: [place("p1", "gone", "s1"), place("p2", "a", "s2")] })];
  const plan = planAiExhibitions(input({ hangable: [work("a"), work("b")], allAiIds: ["a", "b"], exhibitions: rooms }));
  assert.deepEqual(plan.removals.map((r) => [r.placementId, r.reason]), [["p1", "no-longer-hangable"]]);
  assert.deepEqual(plan.additions.map((a) => [a.slot.id, a.work.id]), [["s1", "b"]]);
});

test("drops an opted-out artist's work from an auto room but keeps it in a hand-curated one", () => {
  const optedOut = work("x");
  const rooms = [
    room("auto", { placements: [place("p1", "x", "s1")] }),
    room("mine", { fillMode: "manual", placements: [place("p2", "x", "s1")] }),
  ];
  const plan = planAiExhibitions({ allAiIds: new Set(["x"]), hangable: new Map([["x", optedOut]]), autoHangable: [], exhibitions: rooms });
  assert.deepEqual(plan.removals.map((r) => r.placementId), ["p1"]);
});

test("pulls an AI work out of a regular exhibition", () => {
  const regular = { id: "reg", contentKind: "regular", fillMode: "manual", status: "published", slots: [], placements: [place("p1", "a", "front"), place("p2", "human", "back")] };
  const plan = planAiExhibitions(input({ allAiIds: ["a"], hangable: [work("a")], exhibitions: [regular] }));
  assert.deepEqual(plan.removals.map((r) => [r.placementId, r.reason]), [["p1", "ai-in-regular-exhibition"]]);
});

test("only trims hand-curated and open-call rooms, never fills them", () => {
  const rooms = [room("manual", { fillMode: "manual" }), room("call", { fillMode: "open_call" })];
  const plan = planAiExhibitions(input({ exhibitions: rooms, autoHangable: [] }));
  assert.deepEqual(plan.additions, []);
  const withWork = planAiExhibitions(input({ exhibitions: rooms }));
  assert.deepEqual(withWork.additions, []);
  assert.equal(withWork.leftover.length, 3);
});

test("does not fill a room that is not published", () => {
  const plan = planAiExhibitions(input({ exhibitions: [room("r1", { status: "draft" })] }));
  assert.deepEqual(plan.additions, []);
  assert.equal(plan.leftover.length, 3);
});

test("assignToSlots stops at the shorter list", () => {
  assert.equal(assignToSlots([slot("s1")], [work("a"), work("b")]).length, 1);
  assert.equal(assignToSlots([slot("s1"), slot("s2")], [work("a")]).length, 1);
});

test("slotScale shrinks a work to fit its slot and never enlarges it", () => {
  assert.equal(slotScale(slot("s", { width: 1, height: 1 }), { widthCm: 200, heightCm: 100 }), 0.5);
  assert.equal(slotScale(slot("s", { width: 2, height: 2 }), { widthCm: 100, heightCm: 100 }), 1);
  assert.equal(slotScale(slot("s", { wallId: undefined }), { widthCm: 100, heightCm: 100 }), null);
});
