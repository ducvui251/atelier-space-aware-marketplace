import assert from "node:assert/strict";
import test from "node:test";
import { statusForScore, updateFor } from "./ai-provenance.mjs";

const ID = "11111111-1111-4111-8111-111111111111";

test("a score at or above the threshold is detected, below it clean", () => {
  assert.equal(statusForScore(0.5), "detected");
  assert.equal(statusForScore(0.499), "clean");
  assert.equal(statusForScore(0.8, 0.8), "detected");
  assert.equal(statusForScore(0.95, 0.8), "detected");
  assert.equal(statusForScore(0.79, 0.8), "clean");
  assert.equal(statusForScore(0.4, 0.5), "clean");
});

test("the update only touches a work that is still unscanned", () => {
  const sql = updateFor(ID, 0.91, "Organika/sdxl-detector", 0.8);
  assert.match(sql, /set ai_score = 0\.910, ai_model = 'Organika\/sdxl-detector', ai_detection_status = 'detected'/);
  assert.match(sql, new RegExp(`where id = '${ID}' and ai_detection_status = 'none';$`));
});

test("a low score stores a clean status", () => {
  assert.match(updateFor(ID, 0.12, "m", 0.8), /ai_detection_status = 'clean'/);
});

test("quotes in the model name cannot break out of the statement", () => {
  assert.match(updateFor(ID, 0.5, "o'brien; drop table x", 0.8), /ai_model = 'o''brien; drop table x'/);
});

test("nothing is written for a bad id or an unusable score", () => {
  assert.equal(updateFor("1; drop table artworks", 0.5, "m"), null);
  assert.equal(updateFor(ID, NaN, "m"), null);
  assert.equal(updateFor(ID, 1.5, "m"), null);
  assert.equal(updateFor(ID, -0.1, "m"), null);
});
