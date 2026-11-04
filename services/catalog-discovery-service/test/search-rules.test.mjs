import test from "node:test";
import assert from "node:assert/strict";
import { searchArtworks } from "../src/domain/search-rules.ts";

const work = (id, over = {}) => ({ id, title: id, artist: "A", medium: "Oil", style: ["Oil Painting"], dominantColors: ["Blue"], orientation: "portrait", editionType: "original", availability: "available", price: 500, widthCm: 30, heightCm: 40, ...over });
const ids = (list) => list.map(item => item.id);

test("several values in one group match any of them", () => {
  const all = [work("a", { style: ["Oil Painting"] }), work("b", { style: ["Tempera"] }), work("c", { style: ["Fresco"] })];
  assert.deepEqual(ids(searchArtworks(all, { style: "Oil Painting,Tempera" })), ["a", "b"]);
  assert.deepEqual(ids(searchArtworks(all, { style: "Fresco" })), ["c"]);
});

test("a work with several styles or colours matches when any one of them is chosen", () => {
  const all = [work("a", { style: ["Oil Painting", "Landscape"], dominantColors: ["Blue", "Sand"] }), work("b", { style: ["Tempera"], dominantColors: ["Red"] })];
  assert.deepEqual(ids(searchArtworks(all, { style: "Landscape,Fresco" })), ["a"]);
  assert.deepEqual(ids(searchArtworks(all, { color: "Sand,Red" })), ["a", "b"]);
});

test("different groups all have to match", () => {
  const all = [work("a", { orientation: "portrait", availability: "sold" }), work("b", { orientation: "portrait" }), work("c", { orientation: "landscape" })];
  assert.deepEqual(ids(searchArtworks(all, { orientation: "portrait,square", availability: "available" })), ["b"]);
});

test("orientation, edition and availability accept lists too", () => {
  const all = [work("a", { editionType: "limited-edition" }), work("b"), work("c", { availability: "sold" })];
  assert.deepEqual(ids(searchArtworks(all, { edition: "limited-edition,original", availability: "available,sold" })), ["a", "b", "c"]);
});

test("size groups use a work's longest side: small to 50 cm, medium to 100, large to 150, extra large beyond", () => {
  const all = [work("small", { widthCm: 20, heightCm: 50 }), work("medium", { widthCm: 60, heightCm: 100 }), work("large", { widthCm: 101, heightCm: 40 }), work("xl", { widthCm: 150.5, heightCm: 80 })];
  assert.deepEqual(ids(searchArtworks(all, { size: "small" })), ["small"]);
  assert.deepEqual(ids(searchArtworks(all, { size: "medium,large" })), ["medium", "large"]);
  assert.deepEqual(ids(searchArtworks(all, { size: "xl" })), ["xl"]);
});

test("price ranges are alternatives, an empty end is open, and min/max still narrow further", () => {
  const all = [work("a", { price: 100 }), work("b", { price: 300 }), work("c", { price: 800 }), work("d", { price: 5000 })];
  assert.deepEqual(ids(searchArtworks(all, { priceRanges: "0-250,501-1000" })), ["a", "c"]);
  assert.deepEqual(ids(searchArtworks(all, { priceRanges: "2001-" })), ["d"]);
  assert.deepEqual(ids(searchArtworks(all, { priceRanges: "0-250,251-500", minPrice: 200 })), ["b"]);
});

test("blank, unknown and malformed values do not hide everything", () => {
  const all = [work("a"), work("b")];
  assert.deepEqual(ids(searchArtworks(all, { style: ",,", size: "", priceRanges: "x-y" })), ["a", "b"]);
  assert.deepEqual(ids(searchArtworks(all, { size: "huge" })), []);
});

test("kind splits Original works from Made with AI, and no kind returns both", () => {
  const all = [
    work("human"),
    work("generated", { creationMethod: "ai_generated" }),
    work("assisted", { creationMethod: "ai_assisted" }),
    work("detected", { aiDetectionStatus: "detected" }),
    work("cleared", { creationMethod: "ai_generated", aiDetectionStatus: "cleared" }),
  ];
  assert.deepEqual(ids(searchArtworks(all, { kind: "human" })), ["human", "cleared"]);
  assert.deepEqual(ids(searchArtworks(all, { kind: "ai" })), ["generated", "assisted", "detected"]);
  assert.equal(searchArtworks(all, {}).length, 5);
});
