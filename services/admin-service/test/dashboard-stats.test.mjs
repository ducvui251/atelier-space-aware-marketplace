import assert from "node:assert/strict";
import test from "node:test";
import { rankTopSellers, splitTrend } from "../src/domain/dashboard-stats.ts";

test("splitTrend keeps the last N items as current and the rest as previous, in order", () => {
  const sixty = Array.from({ length: 60 }, (_, i) => i);
  const { previous, current } = splitTrend(sixty, 30);
  assert.deepEqual(previous, sixty.slice(0, 30));
  assert.deepEqual(current, sixty.slice(30));
});

test("splitTrend copes with a shorter history", () => {
  const { previous, current } = splitTrend(Array.from({ length: 45 }, (_, i) => i), 30);
  assert.equal(previous.length, 15);
  assert.equal(current.length, 30);
  assert.deepEqual(splitTrend([], 30), { previous: [], current: [] });
});

const artworks = new Map([
  ["a1", { title: "Blue Hour", artistId: "p1", artist: "Maria" }],
  ["a2", { title: "Red Door", artistId: "p1", artist: "Maria" }],
  ["a3", { title: "Quiet Field", artistId: "p2", artist: "Noor" }],
  ["a4", { title: "Grey Sea", artistId: "p3", artist: "Ilya" }],
]);

test("artworks rank by orders, then revenue, and are cut to the limit", () => {
  const rows = [
    { artworkId: "a1", revenue: 900, orders: 1 },
    { artworkId: "a2", revenue: 500, orders: 2 },
    { artworkId: "a3", revenue: 700, orders: 2 },
    { artworkId: "a4", revenue: 100, orders: 1 },
  ];
  const { artworks: ranked } = rankTopSellers(rows, artworks, 3);
  assert.deepEqual(ranked.map((row) => row.artworkId), ["a3", "a2", "a1"]);
  assert.deepEqual(ranked[0], { artworkId: "a3", title: "Quiet Field", artistName: "Noor", revenue: 700, orders: 2 });
});

test("artists add up their artworks and rank by revenue", () => {
  const rows = [
    { artworkId: "a1", revenue: 900, orders: 1 },
    { artworkId: "a2", revenue: 500, orders: 2 },
    { artworkId: "a3", revenue: 1300, orders: 1 },
  ];
  const { artists } = rankTopSellers(rows, artworks);
  assert.deepEqual(artists, [
    { artistId: "p1", name: "Maria", revenue: 1400, orders: 3 },
    { artistId: "p2", name: "Noor", revenue: 1300, orders: 1 },
  ]);
});

test("a deleted artwork still shows up as removed and counts for no artist", () => {
  const { artists, artworks: ranked } = rankTopSellers([{ artworkId: "gone", revenue: 400, orders: 1 }], artworks);
  assert.deepEqual(ranked, [{ artworkId: "gone", title: "Removed artwork", artistName: "—", revenue: 400, orders: 1 }]);
  assert.deepEqual(artists, []);
});

test("no sales gives two empty lists", () => {
  assert.deepEqual(rankTopSellers([], artworks), { artists: [], artworks: [] });
});
