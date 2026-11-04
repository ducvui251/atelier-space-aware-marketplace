import assert from "node:assert/strict";
import test from "node:test";
import { DUPLICATE_HAMMING_THRESHOLD, decideDuplicate } from "../src/domain/duplicate-image.ts";

const match = (id, artistId, aiDetectionStatus = "clean", title = `Work ${id}`) => ({ id, artistId, aiDetectionStatus, title });

test("the threshold is a handful of bits out of 64", () => {
  assert.equal(DUPLICATE_HAMMING_THRESHOLD, 6);
});

test("no near-duplicates means nothing to carry over or report", () => {
  assert.deepEqual(decideDuplicate([], "me"), {});
});

test("an admin's ruling on the artist's own earlier copy follows the picture", () => {
  assert.deepEqual(decideDuplicate([match("a", "me", "cleared")], "me"), { inheritStatus: "cleared" });
  assert.deepEqual(decideDuplicate([match("a", "me", "confirmed_ai")], "me"), { inheritStatus: "confirmed_ai" });
});

test("an earlier copy with no ruling carries nothing over", () => {
  for (const status of ["none", "clean", "detected", "disputed", "prompt_mismatch"]) {
    assert.deepEqual(decideDuplicate([match("a", "me", status)], "me"), {});
  }
});

test("a cleared copy outranks a confirmed one", () => {
  assert.deepEqual(decideDuplicate([match("a", "me", "confirmed_ai"), match("b", "me", "cleared")], "me"), { inheritStatus: "cleared" });
});

test("another artist's work is reported as a possible copy, whatever its label", () => {
  assert.deepEqual(decideDuplicate([match("x", "someone", "cleared", "Dawn")], "me"), { copyOf: { id: "x", title: "Dawn" } });
});

test("both can apply at once", () => {
  const outcome = decideDuplicate([match("a", "me", "cleared"), match("x", "someone", "clean", "Dawn")], "me");
  assert.deepEqual(outcome, { inheritStatus: "cleared", copyOf: { id: "x", title: "Dawn" } });
});
