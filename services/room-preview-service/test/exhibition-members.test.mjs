import test from "node:test";
import assert from "node:assert/strict";
import { inviteMember, listMembers, removeMember, respondToInvite } from "../src/infrastructure/exhibition-members.ts";

const HOST = "11111111-1111-4111-8111-111111111111";
const id = n => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

function fixture() {
  let state = { members: new Map(), placements: [], events: [] };
  const exhibition = { id: "room", title: "Shared", exhibition_type: "private", status: "draft", creator_id: HOST };
  const artists = new Map([[HOST, { displayName: "Host", verificationStatus: "verified" }]]);
  for (let n = 1; n <= 8; n++) artists.set(id(n), { displayName: `Artist ${n}`, verificationStatus: "verified" });
  const dependencies = {
    transaction: async work => { const snapshot = { members: new Map(state.members), placements: [...state.placements], events: [...state.events] }; try { return await work({}); } catch (error) { state = snapshot; throw error; } },
    requestInternalService: async (_, path) => { const artist = artists.get(path.split("/").at(-1)); if (!artist) { const error = new Error("missing"); error.status = 404; throw error; } return artist; },
    query: async (sql, p) => {
      if (sql.includes("from room_preview.exhibitions")) { assert.match(sql, /for update/); return [exhibition]; }
      if (sql.includes("insert into room_preview.event_outbox")) { state.events.push({ type: p[0], data: JSON.parse(p[3]) }); return []; }
      if (sql.includes("count(*)")) return [{ count: [...state.members.values()].filter(m => ["invited", "accepted"].includes(m.status)).length }];
      if (sql.includes("insert into room_preview.exhibition_members")) { state.members.set(p[1], { artist_id: p[1], status: "invited", invited_at: "now", responded_at: null }); return [state.members.get(p[1])]; }
      if (sql.includes("update room_preview.exhibition_members")) { const row = state.members.get(p[1]); row.status = p[2]; row.responded_at = "now"; return [row]; }
      if (sql.includes("delete from room_preview.exhibition_placements")) { const gone = state.placements.filter(x => x.contributor_id === p[1]); state.placements = state.placements.filter(x => x.contributor_id !== p[1]); return gone; }
      if (sql.includes("from room_preview.exhibition_members") && sql.includes("artist_id::text = $2")) return state.members.has(p[1]) ? [state.members.get(p[1])] : [];
      if (sql.includes("from room_preview.exhibition_members")) return [...state.members.values()];
      throw Error(sql);
    },
  };
  const host = { id: HOST, role: "artist" };
  const call = (fn, ...args) => fn("room", ...args, "correlation", dependencies);
  return { exhibition, artists, dependencies, state: () => state, host, call };
}

const invite = (f, who, artistId) => f.call(inviteMember, who, artistId);
const respond = (f, artist, accept) => f.call(respondToInvite, artist, accept);
const remove = (f, who, artistId) => f.call(removeMember, who, artistId);

test("the host invites an artist: one pending seat and one invitation event", async () => {
  const f = fixture();
  const member = await invite(f, f.host, id(1));
  assert.equal(member.status, "invited");
  assert.deepEqual(f.state().events.map(e => e.type), ["ExhibitionInvited"]);
  assert.equal(f.state().events[0].data.artistId, id(1));
  assert.equal(f.state().events[0].data.hostName, "Host");
});

test("only the host or an admin can invite", async () => {
  const f = fixture();
  await assert.rejects(invite(f, { id: id(2), role: "artist" }, id(1)), { status: 403 });
  await invite(f, { id: id(9), role: "admin" }, id(1));
});

test("an artist who is not verified, or does not exist, cannot be invited", async () => {
  const f = fixture();
  f.artists.get(id(1)).verificationStatus = "pending";
  await assert.rejects(invite(f, f.host, id(1)), { status: 403 });
  await assert.rejects(invite(f, f.host, id(99)), { status: 404 });
});

test("a suspended artist cannot be invited", async () => {
  const f = fixture();
  f.artists.get(id(1)).suspended = true;
  await assert.rejects(invite(f, f.host, id(1)), { status: 403 });
});

test("six seats including the host: the sixth artist is refused", async () => {
  const f = fixture();
  for (let n = 1; n <= 5; n++) await invite(f, f.host, id(n));
  await assert.rejects(invite(f, f.host, id(6)), { status: 409, message: /at most 6/ });
});

test("a declined artist can be invited again, and the seat is only held while invited or joined", async () => {
  const f = fixture();
  for (let n = 1; n <= 5; n++) await invite(f, f.host, id(n));
  await respond(f, { id: id(1), role: "artist" }, false);
  await invite(f, f.host, id(6));
  assert.equal((await invite(f, f.host, id(1)).catch(error => error)).status, 409);
});

test("accepting sets the member to accepted and tells the host; repeating the same answer does nothing more", async () => {
  const f = fixture();
  await invite(f, f.host, id(1));
  const artist = { id: id(1), role: "artist" };
  assert.equal((await respond(f, artist, true)).status, "accepted");
  assert.equal((await respond(f, artist, true)).status, "accepted");
  const responded = f.state().events.filter(e => e.type === "ExhibitionInviteResponded");
  assert.equal(responded.length, 1);
  assert.equal(responded[0].data.accepted, true);
});

test("a different answer to an invitation that is already answered or withdrawn is refused, not reported as success", async () => {
  const f = fixture();
  await invite(f, f.host, id(1)); await invite(f, f.host, id(2));
  await respond(f, { id: id(1), role: "artist" }, true);
  await assert.rejects(respond(f, { id: id(1), role: "artist" }, false), { status: 409, message: /no longer open/ });
  await remove(f, f.host, id(2));
  await assert.rejects(respond(f, { id: id(2), role: "artist" }, true), { status: 409, message: /no longer open/ });
  assert.equal(f.state().members.get(id(2)).status, "removed");
});

test("an artist who lost verification can still decline", async () => {
  const f = fixture();
  await invite(f, f.host, id(1));
  f.artists.get(id(1)).verificationStatus = "rejected";
  assert.equal((await respond(f, { id: id(1), role: "artist" }, false)).status, "declined");
});

test("withdrawing an invitation says so in the event, so the artist is not told they were removed from a room they never joined", async () => {
  const f = fixture();
  await invite(f, f.host, id(1));
  await remove(f, f.host, id(1));
  assert.equal(f.state().events.find(e => e.type === "ExhibitionMemberRemoved").data.wasInvited, true);
  await invite(f, f.host, id(1)); await respond(f, { id: id(1), role: "artist" }, true);
  await remove(f, f.host, id(1));
  assert.equal(f.state().events.filter(e => e.type === "ExhibitionMemberRemoved").at(-1).data.wasInvited, false);
});

test("the artist directory is not called while the room is locked", async () => {
  const f = fixture();
  let locked = false;
  const query = f.dependencies.query;
  f.dependencies.query = async (sql, p) => { if (sql.includes("from room_preview.exhibitions")) locked = true; return query(sql, p); };
  const request = f.dependencies.requestInternalService;
  f.dependencies.requestInternalService = async (...args) => { assert.equal(locked, false, "directory call made inside the room lock"); return request(...args); };
  await invite(f, f.host, id(1));
  locked = false;
  await respond(f, { id: id(1), role: "artist" }, true);
});

test("only an invited artist can answer, and not after the room was archived or once they lose verification", async () => {
  const f = fixture();
  await assert.rejects(respond(f, { id: id(1), role: "artist" }, true), { status: 404 });
  await invite(f, f.host, id(1));
  f.exhibition.status = "archived";
  await assert.rejects(respond(f, { id: id(1), role: "artist" }, true), { status: 409 });
  f.exhibition.status = "draft";
  f.artists.get(id(1)).verificationStatus = "rejected";
  await assert.rejects(respond(f, { id: id(1), role: "artist" }, true), { status: 403 });
});

test("a member who leaves loses their artworks and nobody else's", async () => {
  const f = fixture();
  await invite(f, f.host, id(1)); await respond(f, { id: id(1), role: "artist" }, true);
  f.state().placements.push({ id: "a", contributor_id: id(1) }, { id: "b", contributor_id: HOST });
  assert.deepEqual(await remove(f, { id: id(1), role: "artist" }, id(1)), { removed: true });
  assert.equal(f.state().members.get(id(1)).status, "left");
  assert.deepEqual(f.state().placements.map(x => x.id), ["b"]);
  const event = f.state().events.find(e => e.type === "ExhibitionMemberRemoved");
  assert.equal(event.data.placementsRemoved, 1);
  assert.equal(event.data.removedBy, "self");
});

test("the host can remove a member or revoke an invitation; other members cannot", async () => {
  const f = fixture();
  await invite(f, f.host, id(1)); await respond(f, { id: id(1), role: "artist" }, true);
  await invite(f, f.host, id(2));
  await assert.rejects(remove(f, { id: id(1), role: "artist" }, id(2)), { status: 403 });
  await remove(f, f.host, id(2));
  assert.equal(f.state().members.get(id(2)).status, "removed");
  f.state().placements.push({ id: "a", contributor_id: id(1) });
  await remove(f, f.host, id(1));
  assert.equal(f.state().members.get(id(1)).status, "removed");
  assert.equal(f.state().placements.length, 0);
  assert.equal(f.state().events.find(e => e.data.artistId === id(1) && e.type === "ExhibitionMemberRemoved").data.removedBy, "host");
});

test("the host cannot remove themselves", async () => {
  const f = fixture();
  await assert.rejects(remove(f, f.host, HOST), { status: 400 });
});

test("only private rooms have members", async () => {
  for (const type of ["public", "individual"]) {
    const f = fixture();
    f.exhibition.exhibition_type = type;
    await assert.rejects(invite(f, f.host, id(1)), { status: 400 });
    await assert.rejects(respond(f, { id: id(1), role: "artist" }, true), { status: 400 });
    await assert.rejects(remove(f, f.host, id(1)), { status: 400 });
  }
});

test("listing returns every member row", async () => {
  const f = fixture();
  await invite(f, f.host, id(1));
  const members = await listMembers("room", { query: f.dependencies.query });
  assert.equal(members.length, 1);
  assert.equal(members[0].artistId, id(1));
});

test("member dates are read back as ISO text, not Postgres +00 text", async () => {
  const seen = [];
  await listMembers("room", { query: async sql => { seen.push(sql); return []; } });
  assert.match(seen[0], /to_char\(invited_at at time zone 'UTC'/);
  assert.doesNotMatch(seen[0], /invited_at::text/);
});

test("once the room is open to everyone nobody new can be invited, but a draft or a members-only room still takes invitations", async () => {
  for (const status of ["draft", "artists"]) {
    const f = fixture();
    f.exhibition.status = status;
    assert.equal((await invite(f, f.host, id(1))).status, "invited");
  }
  const f = fixture();
  f.exhibition.status = "published";
  await assert.rejects(invite(f, f.host, id(1)), { status: 409, message: /open to everyone/ });
  assert.equal(f.state().members.size, 0);
  assert.deepEqual(f.state().events, []);
});

test("a member cannot leave a room that is open to everyone, so the public exhibition never loses works without the host", async () => {
  const f = fixture();
  await invite(f, f.host, id(1)); await respond(f, { id: id(1), role: "artist" }, true);
  f.state().placements.push({ id: "a", contributor_id: id(1) }, { id: "b", contributor_id: HOST });
  f.exhibition.status = "published";
  await assert.rejects(remove(f, { id: id(1), role: "artist" }, id(1)), { status: 409, message: /open to everyone/ });
  assert.equal(f.state().members.get(id(1)).status, "accepted");
  assert.deepEqual(f.state().placements.map(x => x.id), ["a", "b"]);
  f.exhibition.status = "artists";
  assert.deepEqual(await remove(f, { id: id(1), role: "artist" }, id(1)), { removed: true });
  assert.deepEqual(f.state().placements.map(x => x.id), ["b"]);
});

test("in a room open to everyone an invited artist can still turn the invitation down, and the host can still remove a member", async () => {
  const f = fixture();
  await invite(f, f.host, id(1)); await invite(f, f.host, id(2)); await respond(f, { id: id(2), role: "artist" }, true);
  f.state().placements.push({ id: "m", contributor_id: id(2) });
  f.exhibition.status = "published";
  assert.deepEqual(await remove(f, { id: id(1), role: "artist" }, id(1)), { removed: true });
  assert.deepEqual(await remove(f, f.host, id(2)), { removed: true });
  assert.deepEqual(f.state().placements, []);
});
