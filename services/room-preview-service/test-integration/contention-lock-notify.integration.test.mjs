// Contention, layout lock and live-notification latency against the real room-preview server and a real Postgres
// with every migration applied (same setup as private-group.integration.test.mjs; only artist-artwork-service is a stub).
// Every scenario counts its outcomes over many rounds and prints one "EVIDENCE {json}" line before asserting,
// so a bad result is recorded as it happened instead of stopping at the first failing round.
// Uses its own ports so it can run in the same `node --test` invocation as the other integration file.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { createServer } from "node:http";
import { performance } from "node:perf_hooks";
import { after, before, test } from "node:test";
import { fileURLToPath } from "node:url";
import { getPool, query } from "@atelier/persistence";

const TOKEN = process.env.ATELIER_INTERNAL_SERVICE_TOKEN;
const SERVICE_PORT = 4117;
const STUB_PORT = 5009;
const BASE = `http://127.0.0.1:${SERVICE_PORT}/v1/room-preview/exhibitions`;
const RACE_ROUNDS = Number(process.env.RACE_ROUNDS ?? 30);
const LOCK_ROUNDS = Number(process.env.LOCK_ROUNDS ?? 20);
const NOTIFY_SAMPLES = Number(process.env.NOTIFY_SAMPLES ?? 200);
const SSE_SAMPLES = Number(process.env.SSE_SAMPLES ?? 50);

const evidence = (name, data) => console.log(`EVIDENCE ${JSON.stringify({ name, ...data })}`);
const tally = (values) => values.reduce((acc, v) => ({ ...acc, [v]: (acc[v] ?? 0) + 1 }), {});
function stats(samples) {
  const sorted = [...samples].sort((a, b) => a - b);
  const at = (q) => sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))];
  const round = (v) => Math.round(v * 1000) / 1000;
  return { n: sorted.length, minMs: round(sorted[0]), p50Ms: round(at(0.5)), p95Ms: round(at(0.95)), p99Ms: round(at(0.99)), maxMs: round(sorted[sorted.length - 1]),
    meanMs: round(sorted.reduce((s, v) => s + v, 0) / sorted.length) };
}

// ---------------------------------------------------------------- artist-artwork stub

const artists = new Map();
const artworks = new Map();
function newArtist(name) {
  const id = randomUUID();
  artists.set(id, { id, displayName: name, location: "Hanoi", nationality: "VN", bio: "Test artist", verificationStatus: "verified", imageUrl: "https://example.test/artist.jpg" });
  return id;
}
function newArtwork(artistId) {
  const id = randomUUID();
  const now = new Date().toISOString();
  artworks.set(id, {
    id, title: `Work ${id.slice(0, 8)}`, artistId, artist: artists.get(artistId).displayName, price: 100, currency: "USD",
    widthCm: 60, heightCm: 80, medium: "Oil", style: ["Abstract"], dominantColors: ["#000000"], editionType: "original",
    availability: "available", verificationStatus: "verified", imageUrl: "https://example.test/work.jpg", orientation: "portrait",
    year: 2026, shippingMethod: "calculated", creationMethod: "human", createdAt: now, updatedAt: now,
  });
  return id;
}
const stub = createServer((request, response) => {
  const send = (status, body) => { response.writeHead(status, { "content-type": "application/json" }); response.end(JSON.stringify(body)); };
  if (request.headers["x-service-token"] !== TOKEN) return send(401, { error: "Unauthorized" });
  const match = request.url.match(/^\/v1\/artist-artwork\/(artists|artworks)\/([^/?]+)$/);
  const item = match && (match[1] === "artists" ? artists : artworks).get(decodeURIComponent(match[2]));
  return item ? send(200, item) : send(404, { error: "Not found" });
});

// ---------------------------------------------------------------- real service

let service;
before(async () => {
  assert.ok(TOKEN, "ATELIER_INTERNAL_SERVICE_TOKEN must be set");
  stub.listen(STUB_PORT, "127.0.0.1");
  await once(stub, "listening");
  service = spawn(process.execPath, ["--experimental-strip-types", "--import", "@atelier/config/instrumentation", "src/server.ts"], {
    cwd: fileURLToPath(new URL("..", import.meta.url)),
    env: { ...process.env, ROOM_PREVIEW_PORT: String(SERVICE_PORT), ARTIST_ARTWORK_SERVICE_URL: `http://127.0.0.1:${STUB_PORT}`, AI_EXHIBITION_SYNC_INTERVAL_MS: "0", EVENT_BROKER_URL: "" },
    stdio: ["ignore", "inherit", "inherit"],
  });
  for (let attempt = 0; attempt < 100; attempt++) {
    const ready = await fetch(`http://127.0.0.1:${SERVICE_PORT}/ready`).then((r) => r.status === 200, () => false);
    if (ready) return;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error("room-preview-service did not become ready");
});
after(async () => {
  service?.kill("SIGKILL");
  stub.closeAllConnections();
  stub.close();
  await getPool().end();
});

// ---------------------------------------------------------------- HTTP helpers

async function call(method, path, { actor, role = "artist", body } = {}) {
  const search = new URLSearchParams(actor ? { requesterId: actor, requesterRole: role } : {});
  const response = await fetch(`${BASE}${path}${search.size ? `?${search}` : ""}`, {
    method,
    headers: { "x-service-token": TOKEN, ...(body ? { "content-type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: response.status, body: await response.json() };
}
const describe = (res) => `HTTP ${res.status} ${JSON.stringify(res.body)}`;
function expectStatus(res, status, label = "") {
  assert.equal(res.status, status, `${label} ${describe(res)}`);
  return res.body;
}
const scene = () => ({
  version: 1,
  activeLevelId: "ground",
  levels: [{ id: "ground", name: "Ground", elevation: 0, floor: { width: 20, depth: 20 } }],
  walls: [
    { id: "north", levelId: "ground", start: [-4, -8], end: [4, -8], height: 3.2, thickness: 0.15 },
    { id: "south", levelId: "ground", start: [-4, 8], end: [4, 8], height: 3.2, thickness: 0.15 },
  ],
  imagePlacements: [],
});
const SLOT = (index) => `custom-north-front-${index}`;
async function newRoom(host) {
  const body = { type: "private", creatorType: "artist", creatorId: host, title: "Contention room", slug: `room-${randomUUID()}`, roomTemplateId: "white-cube", scene: scene() };
  return expectStatus(await call("POST", "", { body }), 201, "create room").id;
}
async function join(room, host, artistId) {
  expectStatus(await call("POST", `/${room}/members`, { actor: host, body: { artistId } }), 200, "invite");
  expectStatus(await call("POST", `/${room}/members/respond`, { actor: artistId, body: { accept: true } }), 200, "accept");
}
const open = async (room, host) => expectStatus(await call("PATCH", `/${room}`, { body: { requesterId: host, requesterRole: "artist", status: "artists" } }), 200, "open");
const place = (room, actor, slot, artworkId) => call("POST", `/${room}/contributions`, { actor, body: { action: "place", slotId: SLOT(slot), artworkId } });

/** A private room in the "artists" stage with the host and one accepted member, a new host each time (room cap of 3). */
async function openRoomWithMember(label) {
  const host = newArtist(`${label} host`);
  const member = newArtist(`${label} member`);
  const room = await newRoom(host);
  await join(room, host, member);
  await open(room, host);
  return { host, member, room };
}

// ---------------------------------------------------------------- 1. same slot, two simultaneous requests

test(`two artists place into the same slot at the same moment, ${RACE_ROUNDS} rounds: exactly one succeeds each round`, async () => {
  const rounds = [];
  for (let round = 0; round < RACE_ROUNDS; round++) {
    const { host, member, room } = await openRoomWithMember(`race ${round}`);
    const [hostWork, memberWork] = [newArtwork(host), newArtwork(member)];
    const started = performance.now();
    const results = await Promise.all([place(room, host, 0, hostWork), place(room, member, 0, memberWork)]);
    const elapsedMs = performance.now() - started;
    const rows = await query(`select contributor_id::text, artwork_id::text from room_preview.exhibition_placements where exhibition_id::text = $1 and wall_id = $2`, [room, SLOT(0)]);
    rounds.push({
      round, statuses: results.map((r) => r.status), elapsedMs: Math.round(elapsedMs * 10) / 10,
      errors: results.filter((r) => r.status !== 200).map((r) => r.body.error), rowsInSlot: rows.length,
      winner: results[0].status === 200 && results[1].status !== 200 ? "host" : results[1].status === 200 && results[0].status !== 200 ? "member" : "none-or-both",
    });
  }
  const outcome = rounds.map((r) => [...r.statuses].sort().join("+"));
  const summary = {
    rounds: RACE_ROUNDS, outcomes: tally(outcome), rowsInSlot: tally(rounds.map((r) => r.rowsInSlot)),
    winners: tally(rounds.map((r) => r.winner)), errorMessages: tally(rounds.flatMap((r) => r.errors)), pairElapsed: stats(rounds.map((r) => r.elapsedMs)),
  };
  evidence("http-same-slot-race", { summary, rounds });
  assert.deepEqual(summary.outcomes, { "200+409": RACE_ROUNDS });
  assert.deepEqual(summary.rowsInSlot, { 1: RACE_ROUNDS });
});

// The service serialises on `select ... for update` of the exhibition row; the partial unique index
// public_exhibition_slot (exhibition_id, wall_id) where contributor_id is not null is the last line of defence.
// Bypass the service and race two raw INSERTs into the same slot to see that index on its own.
test(`two raw INSERTs into the same slot in concurrent transactions, ${RACE_ROUNDS} rounds: the unique index lets exactly one commit`, async () => {
  const rounds = [];
  for (let round = 0; round < RACE_ROUNDS; round++) {
    const { host, member, room } = await openRoomWithMember(`raw ${round}`);
    const [a, b] = [await getPool().connect(), await getPool().connect()];
    const insert = (client, contributor) => client.query(
      `insert into room_preview.exhibition_placements(exhibition_id, artwork_id, contributor_id, wall_id) values ($1::uuid, $2::uuid, $3::uuid, $4)`,
      [room, randomUUID(), contributor, SLOT(1)]);
    try {
      await a.query("begin");
      await b.query("begin");
      // Both inserts are in flight before either commits; the second one blocks on the first one's uncommitted index entry.
      const outcomes = await Promise.all([
        insert(a, host).then(() => a.query("commit")).then(() => "committed", async (e) => { await a.query("rollback"); return `error ${e.code}`; }),
        insert(b, member).then(() => b.query("commit")).then(() => "committed", async (e) => { await b.query("rollback"); return `error ${e.code}`; }),
      ]);
      const [{ count }] = await query(`select count(*)::int as count from room_preview.exhibition_placements where exhibition_id::text = $1 and wall_id = $2`, [room, SLOT(1)]);
      rounds.push({ round, outcomes, rowsInSlot: count });
    } finally {
      a.release();
      b.release();
    }
  }
  const summary = { rounds: RACE_ROUNDS, outcomes: tally(rounds.map((r) => [...r.outcomes].sort().join("+"))), rowsInSlot: tally(rounds.map((r) => r.rowsInSlot)) };
  evidence("raw-insert-same-slot-race", { summary, rounds });
  assert.deepEqual(summary.outcomes, { "committed+error 23505": RACE_ROUNDS });
  assert.deepEqual(summary.rowsInSlot, { 1: RACE_ROUNDS });
});

// ---------------------------------------------------------------- 2. layout lock trigger

test(`a direct UPDATE of scene_document on an opened group room is refused by the trigger, ${LOCK_ROUNDS} rooms`, async () => {
  const [{ current_user: role, rolsuper }] = await query(`select current_user, (select rolsuper from pg_roles where rolname = current_user) as rolsuper`);
  const changedScene = JSON.stringify({ ...scene(), walls: [{ id: "east", levelId: "ground", start: [6, -6], end: [6, 6], height: 3.2, thickness: 0.15 }] });
  const rounds = [];
  for (let round = 0; round < LOCK_ROUNDS; round++) {
    const host = newArtist(`lock ${round} host`);
    const room = await newRoom(host);
    // Control: while still a draft (never opened), the layout may change.
    const draftUpdate = await query(`update room_preview.exhibitions set scene_document = $2::jsonb where id::text = $1 returning id`, [room, changedScene]).then((r) => `updated ${r.length}`, (e) => `error ${e.code} ${e.message}`);
    await join(room, host, newArtist(`lock ${round} member`));
    await open(room, host);
    const [before] = await query(`select scene_document::text as scene, first_published_at from room_preview.exhibitions where id::text = $1`, [room]);
    const lockedUpdate = await query(`update room_preview.exhibitions set scene_document = $2::jsonb where id::text = $1`, [room, JSON.stringify(scene())]).then(() => "updated", (e) => `error ${e.code} ${e.message}`);
    const [afterwards] = await query(`select scene_document::text as scene from room_preview.exhibitions where id::text = $1`, [room]);
    // Control: a non-layout column of the same opened room can still change.
    const titleUpdate = await query(`update room_preview.exhibitions set title = 'Renamed' where id::text = $1 returning id`, [room]).then((r) => `updated ${r.length}`, (e) => `error ${e.code} ${e.message}`);
    rounds.push({ round, draftUpdate, firstPublishedAtSet: before.first_published_at !== null, lockedUpdate, sceneUnchanged: before.scene === afterwards.scene, titleUpdate });
  }
  const summary = {
    rounds: LOCK_ROUNDS, dbRole: role, dbRoleIsSuperuser: rolsuper,
    draftUpdate: tally(rounds.map((r) => r.draftUpdate)), lockedUpdate: tally(rounds.map((r) => r.lockedUpdate)),
    sceneUnchanged: tally(rounds.map((r) => r.sceneUnchanged)), titleUpdate: tally(rounds.map((r) => r.titleUpdate)),
  };
  evidence("layout-lock-trigger", { summary });
  assert.deepEqual(summary.draftUpdate, { "updated 1": LOCK_ROUNDS });
  assert.deepEqual(summary.lockedUpdate, { "error P0001 Published group exhibition layout is immutable": LOCK_ROUNDS });
  assert.deepEqual(summary.sceneUnchanged, { true: LOCK_ROUNDS });
  assert.deepEqual(summary.titleUpdate, { "updated 1": LOCK_ROUNDS });
});

// ---------------------------------------------------------------- 3. LISTEN/NOTIFY latency

test(`LISTEN/NOTIFY: latency from COMMIT to the listener receiving the notification, ${NOTIFY_SAMPLES} samples`, async () => {
  const room = await newRoom(newArtist("notify host"));
  const listener = await getPool().connect();
  const writer = await getPool().connect();
  const received = [];
  listener.on("notification", (n) => { if (n.channel === "atelier_exhibition_changed" && n.payload === room) received.push(performance.now()); });
  await listener.query("LISTEN atelier_exhibition_changed");
  const fromSend = [];
  const fromAck = [];
  let beforeCommit = 0;
  let missing = 0;
  let extra = 0;
  try {
    for (let i = 0; i < NOTIFY_SAMPLES; i++) {
      received.length = 0;
      await writer.query("begin");
      await writer.query(`update room_preview.exhibitions set title = $2 where id::text = $1`, [room, `Notify ${i}`]);
      // For the first 20 samples, hold the transaction open 50 ms to show nothing is delivered before COMMIT.
      if (i < 20) await new Promise((resolve) => setTimeout(resolve, 50));
      if (received.length) beforeCommit++;
      const sent = performance.now();
      await writer.query("commit");
      const acked = performance.now();
      const deadline = performance.now() + 2000;
      while (!received.length && performance.now() < deadline) await new Promise((resolve) => setImmediate(resolve));
      if (!received.length) { missing++; continue; }
      fromSend.push(received[0] - sent);
      fromAck.push(received[0] - acked);
      await new Promise((resolve) => setTimeout(resolve, 5));
      if (received.length > 1) extra++;
    }
  } finally {
    await listener.query("UNLISTEN *");
    listener.release();
    writer.release();
  }
  const summary = {
    samples: NOTIFY_SAMPLES, received: fromSend.length, missingAfter2s: missing, deliveredBeforeCommit: beforeCommit, moreThanOnePerCommit: extra,
    commitSentToReceived: stats(fromSend), commitAckToReceived: stats(fromAck),
    note: "same Node process holds both connections; commitSent = just before COMMIT is written, commitAck = after the COMMIT reply is processed (can be negative)",
  };
  evidence("listen-notify-latency", { summary });
  assert.equal(missing, 0);
  assert.equal(beforeCommit, 0);
});

test(`end to end: COMMIT to "event: changed" on the service's SSE stream, ${SSE_SAMPLES} samples`, async () => {
  const room = await newRoom(newArtist("sse host"));
  const controller = new AbortController();
  const response = await fetch(`${BASE}/${room}/events`, { headers: { "x-service-token": TOKEN }, signal: controller.signal });
  assert.equal(response.status, 200);
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  const waitFor = async (marker, timeoutMs) => {
    const deadline = performance.now() + timeoutMs;
    while (!buffer.includes(marker)) {
      const remaining = deadline - performance.now();
      if (remaining <= 0) return null;
      const chunk = await Promise.race([reader.read(), new Promise((resolve) => setTimeout(() => resolve("timeout"), remaining))]);
      if (chunk === "timeout" || chunk.done) return null;
      buffer += decoder.decode(chunk.value, { stream: true });
    }
    const at = performance.now();
    buffer = buffer.slice(buffer.indexOf(marker) + marker.length);
    return at;
  };
  assert.ok(await waitFor("event: ready", 5000), "SSE ready");
  const writer = await getPool().connect();
  const latencies = [];
  let missing = 0;
  try {
    for (let i = 0; i < SSE_SAMPLES; i++) {
      await writer.query("begin");
      await writer.query(`update room_preview.exhibitions set title = $2 where id::text = $1`, [room, `SSE ${i}`]);
      const sent = performance.now();
      await writer.query("commit");
      const at = await waitFor("event: changed", 3000);
      if (at === null) { missing++; continue; }
      latencies.push(at - sent);
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
  } finally {
    writer.release();
    controller.abort();
  }
  const summary = { samples: SSE_SAMPLES, received: latencies.length, missingAfter3s: missing, commitSentToSseEvent: stats(latencies),
    note: "path: COMMIT -> Postgres NOTIFY -> service's single LISTEN connection -> SSE write -> fetch reader in the test process; all in one container" };
  evidence("sse-end-to-end-latency", { summary });
  assert.equal(missing, 0);
});
