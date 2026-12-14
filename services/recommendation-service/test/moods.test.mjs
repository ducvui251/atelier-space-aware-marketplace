import assert from "node:assert/strict";
import test from "node:test";
import { rankByMood, tagMoods } from "../src/domain/moods.ts";
import { pickForYou } from "../src/domain/picked-for-you.ts";

// Six orthogonal "mood" directions in 6-D, so each test picture's fit is easy to read.
const MOODS = ["calm", "warm", "energetic", "dramatic", "nostalgic", "dreamy"];
const axis = (k) => MOODS.map((_, i) => (i === k ? 1 : 0));
const prototypes = Object.fromEntries(MOODS.map((mood, k) => [mood, axis(k)]));
const unit = (values) => {
  const length = Math.hypot(...values);
  return Float32Array.from(values.map((value) => value / length));
};

test("each work's main mood is the one it fits best compared with the rest of the catalogue", () => {
  const embeddings = new Map([
    ["lake", unit([0.9, 0.1, 0.1, 0.1, 0.3, 0.2])],
    ["fire", unit([0.1, 0.3, 0.9, 0.1, 0.3, 0.1])],
    ["storm", unit([0.1, 0.1, 0.2, 0.9, 0.3, 0.1])],
    ["ruins", unit([0.1, 0.2, 0.1, 0.2, 0.9, 0.3])],
    ["mist", unit([0.4, 0.1, 0.1, 0.1, 0.3, 0.9])],
    ["hearth", unit([0.1, 0.9, 0.2, 0.1, 0.3, 0.1])],
  ]);
  const tags = tagMoods(embeddings, prototypes);
  assert.deepEqual(Object.fromEntries([...tags].map(([id, tag]) => [id, tag.primary])), { lake: "calm", fire: "energetic", storm: "dramatic", ruins: "nostalgic", mist: "dreamy", hearth: "warm" });
  // Every raw score leans "nostalgic" (0.3 everywhere), yet only the work that stands out on it gets that mood.
  assert.equal([...tags.values()].filter((tag) => tag.primary === "nostalgic").length, 1);
  assert.ok(tags.get("lake").secondary.length <= 2);
  assert.equal(tagMoods(new Map(), prototypes).size, 0);
});

test("a mood's list puts main-mood works first, then works where it is a second mood, best fit first", () => {
  const tags = new Map([
    ["a", { primary: "calm", secondary: [], scores: [1.5, 0, 0, 0, 0, 0] }],
    ["b", { primary: "calm", secondary: [], scores: [2.5, 0, 0, 0, 0, 0] }],
    ["c", { primary: "dreamy", secondary: ["calm"], scores: [3, 0, 0, 0, 0, 4] }],
    ["d", { primary: "warm", secondary: [], scores: [0, 2, 0, 0, 0, 0] }],
  ]);
  assert.deepEqual(rankByMood(tags, "calm"), ["b", "a", "c"]);
  assert.deepEqual(rankByMood(tags, "calm", (id) => id !== "b"), ["a", "c"]);
});

const work = (id, primary, extra = {}) => ({ id, title: id, artistId: "artist", artist: "A", price: 500, currency: "USD", widthCm: 50, heightCm: 50, medium: "", style: ["Landscape"], dominantColors: [], editionType: "original", availability: "available", verificationStatus: "verified", imageUrl: "", orientation: "square", year: 2024, ...extra, _mood: primary });
const catalogue = [
  work("seen", "calm"),
  work("calm-1", "calm"),
  work("calm-2", "calm", { price: 5000 }),
  work("calm-sold", "calm", { availability: "sold" }),
  work("calm-3", "calm", { style: ["Portrait"] }),
  work("calm-4", "calm"),
  work("drama-1", "dramatic"),
  work("drama-2", "dramatic", { style: ["Portrait"] }),
  work("warm-1", "warm"),
];
const tagsOf = (artworks) => new Map(artworks.map((artwork) => [artwork.id, { primary: artwork._mood, secondary: [], scores: [] }]));

test("picks follow the mood, style and price of what the visitor touched, and leave out what they already touched or cannot buy", () => {
  const result = pickForYou({ artworks: catalogue, tags: tagsOf(catalogue), signals: [{ kind: "save", artworkId: "seen" }], popularity: new Map(), limit: 6 });
  const ids = result.items.map((item) => item.artworkId);
  assert.ok(!ids.includes("seen") && !ids.includes("calm-sold"));
  // Same mood, style and price beats a pricier one, which beats a different style.
  assert.deepEqual(result.items.filter((item) => !item.fresh).map((item) => item.artworkId), ["calm-1", "calm-4", "calm-2", "calm-3"]);
  assert.deepEqual(result.basis, { mood: "calm", kind: "save" });
});

test("two works from moods the visitor has not touched are mixed in third and sixth", () => {
  const result = pickForYou({ artworks: catalogue, tags: tagsOf(catalogue), signals: [{ kind: "save", artworkId: "seen" }], popularity: new Map(), limit: 6 });
  assert.equal(result.items.length, 6);
  assert.deepEqual(result.items.map((item) => item.fresh), [false, false, true, false, false, true]);
  for (const item of result.items.filter((item) => item.fresh)) assert.notEqual(catalogue.find((artwork) => artwork.id === item.artworkId)._mood, "calm");
});

test("a first mood click alone is enough to start, and the reason names the strongest action", () => {
  const clicked = pickForYou({ artworks: catalogue, tags: tagsOf(catalogue), signals: [{ kind: "mood", mood: "dramatic" }], popularity: new Map(), limit: 3 });
  assert.deepEqual(clicked.items.map((item) => item.artworkId), ["drama-1", "drama-2"]);
  assert.deepEqual(clicked.basis, { mood: "dramatic", kind: "mood" });
  const carted = pickForYou({ artworks: catalogue, tags: tagsOf(catalogue), signals: [{ kind: "mood", mood: "calm" }, { kind: "view", artworkId: "calm-1" }, { kind: "cart", artworkId: "calm-2" }], popularity: new Map(), limit: 3 });
  assert.deepEqual(carted.basis, { mood: "calm", kind: "cart" });
});

test("no signals, no picks", () => {
  assert.deepEqual(pickForYou({ artworks: catalogue, tags: tagsOf(catalogue), signals: [], popularity: new Map(), limit: 6 }), { items: [], basis: null });
});
