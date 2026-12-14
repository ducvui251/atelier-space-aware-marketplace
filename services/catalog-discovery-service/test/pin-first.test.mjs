import assert from "node:assert/strict";
import test from "node:test";
import { pinFirst, rankFirst } from "../src/domain/pin-first.ts";

const items = ["a", "b", "c", "d", "e"].map((id) => ({ id }));
const ids = (list) => list.map((item) => item.id);

test("puts the pinned items first", () => {
  assert.deepEqual(ids(pinFirst(items, new Set(["d", "b"]))).slice(0, 2).sort(), ["b", "d"]);
});

test("keeps the relative order inside both groups", () => {
  assert.deepEqual(ids(pinFirst(items, new Set(["e", "b"]))), ["b", "e", "a", "c", "d"]);
});

test("returns the same order for an empty id set", () => {
  assert.deepEqual(ids(pinFirst(items, new Set())), ["a", "b", "c", "d", "e"]);
});

test("ignores ids that are not in the list", () => {
  assert.deepEqual(ids(pinFirst(items, new Set(["zzz", "c"]))), ["c", "a", "b", "d", "e"]);
});

test("does not mutate the input array", () => {
  const input = [...items];
  const out = pinFirst(input, new Set(["e"]));
  assert.deepEqual(ids(input), ["a", "b", "c", "d", "e"]);
  assert.notEqual(out, input);
});

test("the browse ranking comes before exhibition priority and retains every other work", () => {
  const featuredFirst = pinFirst(items, new Set(["c", "d"]));
  const ranked = rankFirst(featuredFirst, ["e", "missing", "a", "e"]);
  assert.deepEqual(ids(ranked), ["e", "a", "c", "d", "b"]);
  assert.deepEqual(ids(featuredFirst), ["c", "d", "a", "b", "e"]);
});
