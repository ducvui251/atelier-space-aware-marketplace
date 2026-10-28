import test from "node:test";
import assert from "node:assert/strict";
import { canManageExhibition, countOpenPrivateRooms, listExhibitions } from "../src/infrastructure/exhibition-repository.ts";

const room = (type, creatorType, creatorId) => ({ type, creatorType, creatorId });

test("the host of a private room manages it; other artists do not; admins always do", () => {
  const priv = room("private", "artist", "host");
  assert.equal(canManageExhibition(priv, { id: "host", role: "artist" }), true);
  assert.equal(canManageExhibition(priv, { id: "other", role: "artist" }), false);
  assert.equal(canManageExhibition(priv, { id: "admin", role: "admin" }), true);
});

test("admin group rooms and curated rooms keep their rules", () => {
  assert.equal(canManageExhibition(room("public", "admin", "admin"), { id: "artist", role: "artist" }), false);
  assert.equal(canManageExhibition(room("individual", "artist", "a"), { id: "a", role: "artist" }), true);
});

test("open rooms are the host's private rooms that are not archived", async () => {
  const seen = [];
  const execute = async (sql, params) => { seen.push({ sql, params }); return [{ count: 2 }]; };
  assert.equal(await countOpenPrivateRooms("host", { query: execute }), 2);
  assert.match(seen[0].sql, /exhibition_type = 'private'/);
  assert.match(seen[0].sql, /status <> 'archived'/);
  assert.deepEqual(seen[0].params, ["host"]);
});

test("rooms can be listed by accepted membership or by pending invitation", async () => {
  const seen = [];
  const execute = async (sql, params) => { seen.push({ sql, params }); return []; };
  await listExhibitions({ memberId: "artist-1" }, { query: execute });
  assert.match(seen[0].sql, /exhibition_members/);
  assert.match(seen[0].sql, /m\.status = 'accepted'/);
  assert.deepEqual(seen[0].params, ["artist-1"]);
  await listExhibitions({ inviteeId: "artist-2" }, { query: execute });
  assert.match(seen[1].sql, /m\.status = 'invited'/);
  assert.match(seen[1].sql, /e\.status <> 'archived'/);
  assert.deepEqual(seen[1].params, ["artist-2"]);
});
