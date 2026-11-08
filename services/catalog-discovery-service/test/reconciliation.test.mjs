import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import test from "node:test";
import { ArtworkCreateRequestSchema } from "@atelier/contracts";
import { createReconciler, parseAiSnapshot, parseSourceSnapshot } from "../src/infrastructure/reconciliation.ts";

test("invalid source records fail before filtering can turn them into an empty replacement", () => {
  assert.throws(() => parseSourceSnapshot({ items: [{ id: "11111111-1111-4111-8111-111111111111", title: "Incomplete" }] }));
  assert.throws(() => parseSourceSnapshot({ items: [null] }));
  assert.throws(() => parseSourceSnapshot({}));
  assert.deepEqual(parseSourceSnapshot({ items: [] }), []);
  const artwork = { ...ArtworkCreateRequestSchema.parse({ artistId: "11111111-1111-4111-8111-111111111111", title: "Complete", medium: "Oil", imageUrl: "https://example.invalid/fixture.jpg", price: 100, widthCm: 60, heightCm: 80 }),
    id: "22222222-2222-4222-8222-222222222222", artist: "Fixture", availability: "available", verificationStatus: "verified", createdAt: "2025-01-01", updatedAt: "2025-01-01", coaUrl: "https://example.invalid/coa" };
  assert.deepEqual(parseSourceSnapshot({ items: [artwork, { ...artwork, verificationStatus: "pending" }] }), [artwork]);
  assert.throws(() => parseSourceSnapshot({ items: [artwork, { ...artwork, price: "broken" }] }));
});

function connection({ acquired = true, recent = false, fail = "" } = {}) {
  const client = new EventEmitter();
  client.calls = [];
  client.query = async (sql) => {
    client.calls.push(sql);
    if (sql.includes(fail) && fail) throw new Error("database failed");
    return { rows: [{ acquired, recent, unlocked: true }] };
  };
  client.release = (destroy) => { client.released = destroy; };
  return client;
}

test("follower skips source and releases its connection", async () => {
  const client = connection({ acquired: false });
  const sync = createReconciler(() => { throw new Error("must not fetch"); }, async () => client);
  assert.equal(await sync(), false);
  assert.equal(client.released, false);
  assert.equal(client.calls.length, 1);
});

test("one connection holds lock across fetch, transaction and success marker", async () => {
  const client = connection();
  const sync = createReconciler(async () => {
    assert.match(client.calls[0], /pg_try_advisory_lock/);
    return [];
  }, async () => client);
  assert.equal(await sync(), true);
  assert.match(client.calls.join("\n"), /BEGIN[\s\S]*delete from[\s\S]*reconciliation_state[\s\S]*COMMIT[\s\S]*pg_advisory_unlock/);
  assert.equal(client.released, false);
});

test("a staggered replica skips a recently committed sync under the lock", async () => {
  const client = connection({ recent: true });
  assert.equal(await createReconciler(() => { throw new Error("must not fetch"); }, async () => client)(), false);
  assert.match(client.calls.at(-1), /pg_advisory_unlock/);
  assert.equal(client.released, false);
});

test("overlapping ticks do not acquire or queue another connection", async () => {
  let release;
  let connections = 0;
  const client = connection();
  const sync = createReconciler(() => new Promise((resolve) => { release = resolve; }), async () => { connections++; return client; });
  const first = sync();
  await new Promise(setImmediate);
  assert.equal(await sync(), false);
  release([]);
  await first;
  assert.equal(connections, 1);
});

test("failed writes roll back and do not mark success", async () => {
  const client = connection({ fail: "delete from" });
  const sync = createReconciler(async () => [], async () => client);
  await assert.rejects(sync(), /database failed/);
  assert.ok(client.calls.includes("ROLLBACK"));
  assert.ok(!client.calls.some((sql) => sql.startsWith("insert into catalog_discovery.reconciliation_state")));
  assert.equal(client.released, false);
});

test("unlock failure destroys connection; lost lock connection never writes", async () => {
  const client = connection({ fail: "pg_advisory_unlock" });
  await createReconciler(async () => [], async () => client)();
  assert.equal(client.released, true);
  const lost = connection();
  const sync = createReconciler(async () => { lost.emit("error", new Error("lost")); return []; }, async () => lost);
  await assert.rejects(sync(), /connection lost/);
  assert.ok(!lost.calls.includes("BEGIN"));
  assert.equal(lost.released, true);
});

test("pool acquisition error leaves the next tick able to retry", async () => {
  const client = connection();
  let fail = true;
  const sync = createReconciler(async () => [], async () => { if (fail) throw new Error("pool unavailable"); return client; });
  await assert.rejects(sync(), /pool unavailable/);
  fail = false;
  assert.equal(await sync(), true);
});

test("AI-labelled works never enter the shop's read model, but a cleared one does", () => {
  const base = { ...ArtworkCreateRequestSchema.parse({ artistId: "11111111-1111-4111-8111-111111111111", title: "Complete", medium: "Oil", imageUrl: "https://example.invalid/fixture.jpg", price: 100, widthCm: 60, heightCm: 80 }),
    id: "22222222-2222-4222-8222-222222222222", artist: "Fixture", availability: "available", verificationStatus: "verified", createdAt: "2025-01-01", updatedAt: "2025-01-01" };
  const ai = (id, extra) => ({ ...base, id, ...extra });
  const items = [
    base,
    ai("33333333-3333-4333-8333-333333333333", { creationMethod: "ai_generated", price: 0, aiTool: "ChatGPT", aiPrompt: "a fox", aiDetectionStatus: "clean" }),
    ai("44444444-4444-4444-8444-444444444444", { aiDetectionStatus: "detected" }),
    ai("55555555-5555-4555-8555-555555555555", { aiMetadataHit: true }),
    ai("66666666-6666-4666-8666-666666666666", { aiDetectionStatus: "cleared", creationMethod: "human" }),
  ];
  assert.deepEqual(parseSourceSnapshot({ items }).map((artwork) => artwork.id), [base.id, "66666666-6666-4666-8666-666666666666"]);
  assert.deepEqual(parseAiSnapshot({ items }).map((artwork) => artwork.id), ["33333333-3333-4333-8333-333333333333", "44444444-4444-4444-8444-444444444444", "55555555-5555-4555-8555-555555555555"]);
  assert.deepEqual(parseAiSnapshot({ items: [{ ...items[1], verificationStatus: "pending" }, { ...items[1], aiDetectionStatus: "prompt_mismatch" }] }), []);
});
