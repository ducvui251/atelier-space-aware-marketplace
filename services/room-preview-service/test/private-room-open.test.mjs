import test from "node:test";
import assert from "node:assert/strict";
import { openPrivateRoom } from "../src/infrastructure/private-room-open.ts";

function fixture({ status = "draft", accepted = 1, openRooms = 1 } = {}) {
  const log = [];
  const dependencies = {
    transaction: async work => work("client"),
    query: async (sql, params, client) => {
      log.push({ sql, params, client });
      if (sql.includes("pg_advisory_xact_lock")) return [];
      if (sql.includes("select status from room_preview.exhibitions")) { assert.match(sql, /for update/); return [{ status }]; }
      if (sql.includes("exhibition_members")) return [{ count: accepted }];
      if (sql.includes("exhibition_type = 'private'")) return [{ count: openRooms }];
      throw Error(sql);
    },
    updateExhibition: async (id, patch, client) => { log.push({ update: id, patch, client }); return { id, ...patch }; },
  };
  const open = (patch = { status: "artists" }) => openPrivateRoom({ id: "room", creatorId: "host" }, patch, dependencies);
  return { open, log };
}

test("the host lock is taken first, then the room lock, and the update runs in the same transaction", async () => {
  const f = fixture();
  await f.open();
  assert.match(f.log[0].sql, /pg_advisory_xact_lock/);
  assert.deepEqual(f.log[0].params, ["private-rooms:host"]);
  assert.match(f.log[1].sql, /for update/);
  const update = f.log.find(entry => entry.update);
  assert.equal(update.client, "client");
});

test("a draft room needs one joined member, counted under the lock", async () => {
  await assert.rejects(fixture({ accepted: 0 }).open(), { status: 409, message: /at least one artist/ });
  assert.equal((await fixture({ accepted: 1 }).open()).status, "artists");
});

test("re-opening an archived room needs a joined member and a free room slot", async () => {
  await assert.rejects(fixture({ status: "archived", accepted: 0 }).open(), { status: 409, message: /at least one artist/ });
  await assert.rejects(fixture({ status: "archived", openRooms: 3 }).open(), { status: 409, message: /at most 3/ });
  assert.equal((await fixture({ status: "archived", openRooms: 2 }).open({ status: "published" })).status, "published");
});

test("the room's own current status decides, not what the caller saw earlier", async () => {
  const f = fixture({ status: "published", accepted: 0, openRooms: 3 });
  assert.equal((await f.open({ status: "artists" })).status, "artists");
  assert.equal(f.log.some(entry => entry.sql?.includes("exhibition_members")), false);
});

test("a room that no longer exists is a 404", async () => {
  const f = fixture();
  const gone = { ...f };
  await assert.rejects(openPrivateRoom({ id: "room", creatorId: "host" }, { status: "artists" }, {
    transaction: async work => work("c"), query: async () => [], updateExhibition: async () => null,
  }), { status: 404 });
});
