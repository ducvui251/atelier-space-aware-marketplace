import assert from "node:assert/strict";
import test from "node:test";
import { imageSource } from "../src/domain/image-source.ts";
import { mostSimilar, visualAffinity } from "../src/domain/similarity.ts";
import { syncEmbeddings } from "../src/application/embedding-sync.ts";

const embeddings = new Map([["a", Float32Array.from([1, 0])], ["near", Float32Array.from([0.8, 0.6])], ["far", Float32Array.from([0, 1])]]);

test("lists the closest vectors first, without the artwork itself", () => {
  assert.deepEqual(mostSimilar(embeddings, "a", 5), ["near", "far"]);
  assert.deepEqual(mostSimilar(embeddings, "unknown", 5), []);
});

test("visual affinity rescales to 0..1 and skips saved works", () => {
  const affinity = visualAffinity(embeddings, new Set(["a"]));
  assert.deepEqual([...affinity.keys()], ["near", "far"]);
  assert.equal(affinity.get("near"), 1);
  assert.equal(affinity.get("far"), 0);
  assert.equal(visualAffinity(embeddings, new Set(["unknown"])).size, 0);
});

test("only fetches the gateway's own images and known image hosts", () => {
  assert.equal(imageSource("/img/a.jpg", "http://web:3000"), "http://web:3000/img/a.jpg");
  assert.equal(imageSource("/img/../api/health", "http://web:3000"), null);
  assert.equal(imageSource("http://postgres:5432/x", "http://web:3000"), null);
  assert.equal(imageSource("https://evil.example/x.jpg", "http://web:3000"), null);
  assert.equal(imageSource("https://abc.supabase.co/x.jpg", "http://web:3000"), "https://abc.supabase.co/x.jpg");
});

const deps = (fetcher, saved) => ({
  artworks: async () => [{ id: "done", imageUrl: "/img/done.jpg" }, { id: "missing", imageUrl: "/img/missing.jpg" }, { id: "new", imageUrl: "/img/new.jpg" }],
  embedded: async () => new Map([["done", "/img/done.jpg"]]),
  save: async (input) => { saved.push(input.artworkId); },
  aiUrl: "http://ai:4109",
  imageBaseUrl: "http://web:3000",
  fetcher,
});

test("embeds what is missing and remembers unreadable pictures", async () => {
  const saved = [];
  const failed = new Set();
  const fetcher = async (url) => {
    if (url.endsWith("/v1/embed")) return Response.json({ embedding: [1, 0], model: "m" });
    return url.endsWith("missing.jpg") ? new Response(null, { status: 404 }) : new Response("image");
  };
  assert.equal(await syncEmbeddings(deps(fetcher, saved), failed), 2);
  assert.deepEqual(saved, ["new"]);
  assert.deepEqual([...failed], ["missing /img/missing.jpg"]);
});

test("stops, without blaming the picture, when the AI service is down", async () => {
  const failed = new Set();
  const fetcher = async (url) => (url.endsWith("/v1/embed") ? new Response(null, { status: 503 }) : new Response("image"));
  assert.equal(await syncEmbeddings(deps(fetcher, []), failed), 0);
  assert.equal(failed.size, 0);
});
