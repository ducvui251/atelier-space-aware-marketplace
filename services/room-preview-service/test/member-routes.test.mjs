import test from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { createServiceServer } from "@atelier/config/http";
import { ContributionError } from "../src/infrastructure/public-exhibition.ts";
import { createMemberRoutes } from "../src/infrastructure/member-routes.ts";

const ARTIST = "22222222-2222-4222-8222-222222222222";
const ROOM = "33333333-3333-4333-8333-333333333333";

async function start(overrides = {}) {
  const calls = [];
  const record = name => async (...args) => { calls.push([name, ...args.slice(0, 4)]); return overrides[name]?.(...args) ?? { artistId: ARTIST, status: "invited", invitedAt: "now" }; };
  const routes = createMemberRoutes({
    inviteMember: record("invite"), respondToInvite: record("respond"), removeMember: async (...a) => { calls.push(["remove", ...a.slice(0, 3)]); return { removed: true }; },
    listMembers: async () => [{ artistId: ARTIST, status: "accepted", invitedAt: "now" }],
    isAcceptedMember: async (_id, artistId) => artistId === "member",
    findExhibitionById: async id => (id === ROOM ? { id, type: "private", creatorId: "host" } : null),
  });
  const server = createServiceServer({ name: "members-test", version: "test", health: () => ({ status: "ok" }), routes, internalToken: "test-token" });
  server.listen(0, "127.0.0.1"); await once(server, "listening");
  const base = `http://127.0.0.1:${server.address().port}/v1/room-preview/exhibitions`;
  const call = (method, path, query, body) => fetch(`${base}/${ROOM}/members${path}?${new URLSearchParams(query)}`, { method, headers: { "content-type": "application/json", "x-service-token": "test-token" }, body: body ? JSON.stringify(body) : undefined });
  return { call, calls, close: () => new Promise(resolve => server.close(resolve)) };
}
const as = (id, role = "artist") => ({ requesterId: id, requesterRole: role });

test("the host invites an artist", async () => {
  const s = await start();
  const response = await s.call("POST", "", as("host"), { artistId: ARTIST });
  assert.equal(response.status, 200);
  assert.deepEqual(s.calls[0].slice(0, 4), ["invite", ROOM, { id: "host", role: "artist" }, ARTIST]);
  await s.close();
});

test("a missing actor or a malformed body is a 400", async () => {
  const s = await start();
  assert.equal((await s.call("POST", "", {}, { artistId: ARTIST })).status, 400);
  assert.equal((await s.call("POST", "", as("host"), { artistId: "nope" })).status, 400);
  assert.equal((await s.call("POST", "/respond", as(ARTIST), { accept: "yes" })).status, 400);
  await s.close();
});

test("respond is its own route and is not taken for a member id", async () => {
  const s = await start();
  assert.equal((await s.call("POST", "/respond", as(ARTIST), { accept: true })).status, 200);
  assert.equal(s.calls[0][0], "respond");
  await s.close();
});

test("removing goes to the member named in the path", async () => {
  const s = await start();
  assert.equal((await s.call("DELETE", `/${ARTIST}`, as("host"))).status, 200);
  assert.deepEqual(s.calls[0], ["remove", ROOM, { id: "host", role: "artist" }, ARTIST]);
  await s.close();
});

test("service rules come back with their status", async () => {
  const s = await start({ invite: async () => { throw new ContributionError(409, "A private group has at most 6 artists, host included"); } });
  const response = await s.call("POST", "", as("host"), { artistId: ARTIST });
  assert.equal(response.status, 409);
  assert.match((await response.json()).error, /at most 6/);
  await s.close();
});

test("only the host, an accepted member or an admin can read the member list", async () => {
  const s = await start();
  assert.equal((await s.call("GET", "", as("host"))).status, 200);
  assert.equal((await s.call("GET", "", as("member"))).status, 200);
  assert.equal((await s.call("GET", "", as("a-1", "admin"))).status, 200);
  assert.equal((await s.call("GET", "", as("stranger"))).status, 403);
  await s.close();
});
