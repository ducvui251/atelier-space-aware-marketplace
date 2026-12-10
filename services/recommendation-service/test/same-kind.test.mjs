import assert from "node:assert/strict";
import test from "node:test";
import { rankSameKind } from "../src/domain/same-kind.ts";

const work = (id, style, extra = {}) => ({ id, style, availability: "available", verificationStatus: "verified", ...extra });
const target = work("t", ["Oil Painting", "Impressionism", "Landscape"]);

test("a shared artwork type outranks a shared subject, and works sharing nothing are left out", () => {
  const artworks = [work("subject", ["Landscape"]), work("type", ["Oil Painting"]), work("none", ["Print"]), target];
  assert.deepEqual(rankSameKind(target, artworks, undefined, 5).map((a) => a.id), ["type", "subject"]);
});

test("between works of the same kind, the one that looks more alike comes first", () => {
  const embeddings = new Map([["t", Float32Array.from([1, 0])], ["near", Float32Array.from([0.8, 0.6])], ["far", Float32Array.from([0, 1])]]);
  const artworks = [work("far", ["Oil Painting"]), work("near", ["Oil Painting"])];
  assert.deepEqual(rankSameKind(target, artworks, embeddings, 5).map((a) => a.id), ["near", "far"]);
});

test("skips sold and unverified works and keeps to the limit", () => {
  const artworks = [work("sold", ["Oil Painting"], { availability: "sold" }), work("pending", ["Oil Painting"], { verificationStatus: "pending" }), work("a", ["Watercolor", "Impressionism"]), work("b", ["Impressionism"])];
  assert.deepEqual(rankSameKind(target, artworks, undefined, 1).map((a) => a.id), ["a"]);
});

test("matches capitals loosely, and a work without styles is matched on looks alone", () => {
  assert.deepEqual(rankSameKind(target, [work("x", ["oil painting"])], undefined, 5).map((a) => a.id), ["x"]);
  const embeddings = new Map([["bare", Float32Array.from([1, 0])], ["alike", Float32Array.from([1, 0])]]);
  assert.deepEqual(rankSameKind(work("bare", []), [work("alike", ["Print"]), work("novector", ["Print"])], embeddings, 5).map((a) => a.id), ["alike"]);
});
