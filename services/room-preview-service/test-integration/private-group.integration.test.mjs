// Private group exhibitions (UC-A11, test cases 40-44) against the real room-preview server and a real Postgres
// with every migration applied. Only artist-artwork-service is a stub. Run through ./compose.yml.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { createServer } from "node:http";
import { after, before, test } from "node:test";
import { fileURLToPath } from "node:url";
import { getPool, query } from "@atelier/persistence";

const TOKEN = process.env.ATELIER_INTERNAL_SERVICE_TOKEN;
const SERVICE_PORT = 4107;
const STUB_PORT = 4999;
const BASE = `http://127.0.0.1:${SERVICE_PORT}/v1/room-preview/exhibitions`;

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

async function call(method, path, { actor, role = "artist", body, params = {} } = {}) {
  const search = new URLSearchParams({ ...params, ...(actor ? { requesterId: actor, requesterRole: role } : {}) });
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
function expectError(res, status, message) {
  expectStatus(res, status);
  if (message) assert.match(res.body.error, message);
}

// Two 8 m walls: 4 positions per side per wall.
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

const createRoom = (host) => call("POST", "", {
  body: { type: "private", creatorType: "artist", creatorId: host, title: "Private room", slug: `room-${randomUUID()}`, roomTemplateId: "white-cube", scene: scene() },
});
async function newRoom(host) {
  const room = expectStatus(await createRoom(host), 201, "create room");
  assert.ok(room.totalSlots > 0, `total_slots must be positive, got ${room.totalSlots}`);
  return room.id;
}
const invite = (room, host, artistId) => call("POST", `/${room}/members`, { actor: host, body: { artistId } });
const respond = (room, artistId, accept) => call("POST", `/${room}/members/respond`, { actor: artistId, body: { accept } });
const removeMember = (room, actor, artistId) => call("DELETE", `/${room}/members/${artistId}`, { actor });
const listMembers = (room, actor) => call("GET", `/${room}/members`, { actor });
const setStatus = (room, host, status) => call("PATCH", `/${room}`, { body: { requesterId: host, requesterRole: "artist", status } });
const contribute = (room, actor, body) => call("POST", `/${room}/contributions`, { actor, body });
const place = (room, actor, slot, artworkId) => contribute(room, actor, { action: "place", slotId: SLOT(slot), artworkId });
const withdraw = (room, actor, placementId) => contribute(room, actor, { action: "withdraw", placementId });

async function join(room, host, artistId) {
  expectStatus(await invite(room, host, artistId), 200, "invite");
  expectStatus(await respond(room, artistId, true), 200, "accept");
}
async function placed(room, actor, slot, artworkId) {
  const body = expectStatus(await place(room, actor, slot, artworkId), 200, "place");
  assert.ok(body.id, "placement id");
  return body.id;
}
async function placements(room) {
  return expectStatus(await call("GET", `/${room}/placements`), 200).items;
}
const placementIds = async (room) => (await placements(room)).map((p) => p.id).sort();
const hostedRooms = async (host) => expectStatus(await call("GET", "", { params: { creatorId: host } }), 200).items;
const memberStatuses = async (room, host) => Object.fromEntries(expectStatus(await listMembers(room, host), 200).items.map((m) => [m.artistId, m.status]));

// ---------------------------------------------------------------- scenarios

test("TC40: a host creates 3 private rooms and the 4th is refused", async () => {
  const host = newArtist("TC40 host");
  const open = await newRoom(host);
  await newRoom(host);
  await newRoom(host);
  await join(open, host, newArtist("TC40 member"));
  assert.equal(expectStatus(await setStatus(open, host, "artists"), 200, "open one room").status, "artists");
  expectError(await createRoom(host), 409, /at most 3/);
  assert.deepEqual((await hostedRooms(host)).map((r) => r.status).sort(), ["artists", "draft", "draft"]);
});

test("TC40: 5 artists can be invited and the 6th (7th counting the host) is refused", async () => {
  const host = newArtist("TC40 host 2");
  const room = await newRoom(host);
  const guests = Array.from({ length: 6 }, (_, i) => newArtist(`TC40 guest ${i}`));
  for (const guest of guests.slice(0, 5)) assert.equal(expectStatus(await invite(room, host, guest), 200).status, "invited");
  // Seats are held by accepted and still-invited artists alike.
  for (const guest of guests.slice(0, 3)) assert.equal(expectStatus(await respond(room, guest, true), 200).status, "accepted");
  expectError(await invite(room, host, guests[5]), 409, /at most 6 artists/);
  assert.deepEqual(await memberStatuses(room, host), Object.fromEntries(guests.slice(0, 5).map((guest, i) => [guest, i < 3 ? "accepted" : "invited"])));
});

test("TC41: accept, decline, withdrawn invitation cannot be accepted afterwards", async () => {
  const [host, b, c, d] = ["host", "B", "C", "D"].map((n) => newArtist(`TC41 ${n}`));
  const room = await newRoom(host);
  for (const guest of [b, c, d]) expectStatus(await invite(room, host, guest), 200);
  assert.equal(expectStatus(await respond(room, b, true), 200).status, "accepted");
  assert.equal(expectStatus(await respond(room, c, false), 200).status, "declined");
  expectStatus(await removeMember(room, host, d), 200, "host withdraws D's invitation");
  expectError(await respond(room, d, true), 409, /^This invitation is no longer open$/);
  assert.deepEqual(await memberStatuses(room, host), { [b]: "accepted", [c]: "declined", [d]: "removed" });
});

test("TC41: the host removes an accepted member and that member's works come down", async () => {
  const [host, b, c] = ["host", "B", "C"].map((n) => newArtist(`TC41 revoke ${n}`));
  const room = await newRoom(host);
  await join(room, host, b);
  await join(room, host, c);
  expectStatus(await setStatus(room, host, "artists"), 200);
  await placed(room, b, 0, newArtwork(b));
  await placed(room, b, 1, newArtwork(b));
  const others = [await placed(room, c, 2, newArtwork(c)), await placed(room, host, 3, newArtwork(host))].sort();

  expectStatus(await removeMember(room, host, b), 200, "host removes accepted member");
  assert.deepEqual(await placementIds(room), others);
  assert.deepEqual(await memberStatuses(room, host), { [b]: "removed", [c]: "accepted" });
  expectError(await place(room, b, 0, newArtwork(b)), 403, /Only members of this group/);
  const events = await query(`select payload from room_preview.event_outbox where aggregate_id = $1::uuid and event_type = 'ExhibitionMemberRemoved'`, [room]);
  assert.equal(events.length, 1);
  assert.equal(events[0].payload.removedBy, "host");
  assert.equal(events[0].payload.placementsRemoved, 2);
});

test("TC42: place, withdraw, host removal with reason, block, and leaving takes only own works down", async () => {
  const [host, b] = ["host", "B"].map((n) => newArtist(`TC42 ${n}`));
  const [work1, work2, work3] = [newArtwork(b), newArtwork(b), newArtwork(b)];
  const hostWork = newArtwork(host);
  const room = await newRoom(host);
  await join(room, host, b);
  expectStatus(await setStatus(room, host, "artists"), 200, "open for artists");

  const first = await placed(room, b, 0, work1);
  const second = await placed(room, b, 1, work2);
  expectStatus(await withdraw(room, b, first), 200, "B withdraws own work");
  const hostPlacement = await placed(room, host, 2, hostWork);
  assert.deepEqual(await placementIds(room), [second, hostPlacement].sort());

  // B is still an accepted member: other people's works stay out of reach.
  assert.equal((await memberStatuses(room, host))[b], "accepted");
  expectError(await withdraw(room, b, hostPlacement), 403, /^Only your own contributions can be changed$/);
  expectError(await place(room, b, 3, newArtwork(host)), 403, /own verified artwork/);
  expectError(await contribute(room, b, { action: "remove", placementId: hostPlacement, reasonCode: "UNSUITABLE_ARTWORK" }), 403, /^Only the host can remove artworks$/);
  assert.deepEqual(await placementIds(room), [second, hostPlacement].sort(), "refused actions must change nothing");

  expectStatus(await contribute(room, host, { action: "remove", placementId: second, reasonCode: "UNSUITABLE_ARTWORK" }), 200, "host removes B's work");
  assert.deepEqual(await placementIds(room), [hostPlacement]);
  const removals = await query(`select artwork_id::text, artist_id::text, admin_id::text, reason_code, slot_id from room_preview.exhibition_removals where exhibition_id = $1::uuid`, [room]);
  assert.deepEqual(removals, [{ artwork_id: work2, artist_id: b, admin_id: host, reason_code: "UNSUITABLE_ARTWORK", slot_id: SLOT(1) }]);
  const events = await query(`select payload from room_preview.event_outbox where aggregate_id = $1::uuid and event_type = 'ExhibitionArtworkRemoved'`, [room]);
  assert.equal(events.length, 1);
  assert.equal(events[0].payload.artistId, b);
  assert.equal(events[0].payload.artworkId, work2);
  assert.equal(events[0].payload.reasonCode, "UNSUITABLE_ARTWORK");

  // The same artwork is blocked in this exhibition, in its old slot and in any other.
  expectError(await place(room, b, 1, work2), 403, /blocked/);
  expectError(await place(room, b, 3, work2), 403, /blocked/);

  const third = await placed(room, b, 3, work3);
  expectError(await contribute(room, host, { action: "remove", placementId: third }), 400, /^Invalid contribution or removal reason$/);
  assert.deepEqual(await placementIds(room), [third, hostPlacement].sort(), "a removal without reasonCode must change nothing");

  expectStatus(await removeMember(room, b, b), 200, "B leaves");
  const left = await placements(room);
  assert.deepEqual(left.map((p) => p.id), [hostPlacement]);
  assert.equal(left.filter((p) => p.contributorId === b).length, 0);
  assert.equal((await memberStatuses(room, host))[b], "left");
});

test("TC43: once published, a member can neither place nor withdraw and the works stay", async () => {
  const [host, b] = ["host", "B"].map((n) => newArtist(`TC43 ${n}`));
  const [work1, work2] = [newArtwork(b), newArtwork(b)];
  const room = await newRoom(host);
  await join(room, host, b);
  expectStatus(await setStatus(room, host, "artists"), 200);
  const existing = await placed(room, b, 0, work1);

  assert.equal(expectStatus(await setStatus(room, host, "published"), 200, "publish").status, "published");
  expectError(await place(room, b, 1, work2), 409, /closed/);
  expectError(await withdraw(room, b, existing), 409, /closed/);
  assert.deepEqual(await placementIds(room), [existing]);
});

test("TC44: who may read the member list, and the invitee/member room lists", async (t) => {
  const [host, accepted, declined, pending, outsider] = ["host", "accepted", "declined", "pending", "outsider"].map((n) => newArtist(`TC44 ${n}`));
  const room = await newRoom(host);
  await join(room, host, accepted);
  expectStatus(await invite(room, host, declined), 200);
  expectStatus(await respond(room, declined, false), 200);
  expectStatus(await invite(room, host, pending), 200);

  const readers = { host, accepted, declined, pending, outsider };
  const observe = async () => Object.fromEntries(await Promise.all(Object.entries(readers).map(async ([name, id]) => [name, (await listMembers(room, id)).status])));
  const expected = { host: 200, accepted: 200, declined: 403, pending: 403, outsider: 403 };

  const draft = await observe();
  t.diagnostic(`TC44 observed GET members in draft: ${JSON.stringify(draft)}`);
  assert.deepEqual(draft, expected, "draft");

  const listed = async (key, id) => expectStatus(await call("GET", "", { params: { [key]: id } }), 200).items.map((item) => item.id);
  assert.deepEqual(await listed("inviteeId", pending), [room]);
  assert.deepEqual(await listed("memberId", accepted), [room]);
  assert.deepEqual(await listed("inviteeId", accepted), []);
  assert.deepEqual(await listed("memberId", pending), []);
  for (const id of [declined, outsider]) {
    assert.deepEqual(await listed("inviteeId", id), []);
    assert.deepEqual(await listed("memberId", id), []);
  }

  for (const status of ["artists", "published", "archived"]) {
    expectStatus(await setStatus(room, host, status), 200, status);
    const seen = await observe();
    t.diagnostic(`TC44 observed GET members in ${status}: ${JSON.stringify(seen)}`);
    assert.deepEqual(seen, expected, status);
  }
});

const ROUNDS = 10;

test("RF: two simultaneous creations with 2 rooms already: exactly one succeeds", async () => {
  for (let round = 0; round < ROUNDS; round++) {
    const host = newArtist(`RF create host ${round}`);
    await newRoom(host);
    await newRoom(host);
    const results = await Promise.all([createRoom(host), createRoom(host)]);
    assert.deepEqual(results.map((r) => r.status).sort(), [201, 409], `round ${round}: ${results.map(describe).join(" | ")}`);
    assert.match(results.find((r) => r.status === 409).body.error, /at most 3/);
    assert.equal((await hostedRooms(host)).length, 3);
  }
});

test("RF: two simultaneous invitations for the last seat: exactly one succeeds", async () => {
  for (let round = 0; round < ROUNDS; round++) {
    // A new host each round so the room cap never interferes.
    const host = newArtist(`RF invite host ${round}`);
    const room = await newRoom(host);
    for (let i = 0; i < 4; i++) expectStatus(await invite(room, host, newArtist(`RF seat ${round}-${i}`)), 200);
    const results = await Promise.all([invite(room, host, newArtist("RF last A")), invite(room, host, newArtist("RF last B"))]);
    assert.deepEqual(results.map((r) => r.status).sort(), [200, 409], `round ${round}: ${results.map(describe).join(" | ")}`);
    assert.match(results.find((r) => r.status === 409).body.error, /at most 6 artists/);
    assert.equal(Object.keys(await memberStatuses(room, host)).length, 5);
  }
});

test("RF: a member who left can neither place nor withdraw", async (t) => {
  const [host, b] = ["host", "B"].map((n) => newArtist(`RF left ${n}`));
  const [work1, work2] = [newArtwork(b), newArtwork(b)];
  const room = await newRoom(host);
  await join(room, host, b);
  expectStatus(await setStatus(room, host, "artists"), 200);
  const own = await placed(room, b, 0, work1);
  const hostPlacement = await placed(room, host, 1, newArtwork(host));
  expectStatus(await removeMember(room, b, b), 200);

  expectError(await place(room, b, 2, work2), 403, /Only members of this group/);
  expectError(await withdraw(room, b, hostPlacement), 403);
  // B's own work was deleted when B left, so its old id no longer names anything: refused as 404, not 403.
  const gone = await withdraw(room, b, own);
  t.diagnostic(`RF observed withdraw of own former placement after leaving: ${describe(gone)}`);
  expectError(gone, 404, /Placement not found/);
  assert.deepEqual(await placementIds(room), [hostPlacement]);
});

test("RF: an archived room does not count towards the limit of 3", async () => {
  const [host, b] = ["host", "B"].map((n) => newArtist(`RF archive ${n}`));
  const room = await newRoom(host);
  await newRoom(host);
  await newRoom(host);
  expectError(await createRoom(host), 409, /at most 3/);

  await join(room, host, b);
  expectStatus(await setStatus(room, host, "artists"), 200);
  expectStatus(await setStatus(room, host, "archived"), 200);
  await newRoom(host);
  // The archived room freed one place only: the cap applies again, also to re-opening it.
  expectError(await createRoom(host), 409, /at most 3/);
  expectError(await setStatus(room, host, "artists"), 409, /at most 3/);
});
