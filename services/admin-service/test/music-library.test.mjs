import assert from "node:assert/strict";
import test from "node:test";
import { createTrack, deleteTrack, getHomeMusic, listTracks, setHomeMusic } from "../src/infrastructure/music-library.ts";

const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

/** A tiny in-memory stand-in for the two tables, answering the library's SQL by what it does. */
function fakeDb() {
  const tracks = [];
  const settings = { home: null };
  let clock = 0;
  const db = async (text, values = []) => {
    if (/select count\(\*\)/.test(text)) return [{ n: tracks.length }];
    if (/insert into admin\.music_tracks/.test(text)) {
      const row = { id: values[0], title: values[1], size_bytes: values[2], created_by: values[3], created_at: new Date(2026, 9, 28, 0, 0, clock++).toISOString() };
      tracks.push(row);
      return [row];
    }
    if (/from admin\.music_tracks order by/.test(text)) return [...tracks].reverse();
    if (/select 1 from admin\.music_tracks where id/.test(text)) return tracks.some((t) => t.id === values[0]) ? [{ one: 1 }] : [];
    if (/delete from admin\.music_tracks/.test(text)) {
      const i = tracks.findIndex((t) => t.id === values[0]);
      if (i < 0) return [];
      tracks.splice(i, 1);
      return [{ id: values[0] }];
    }
    if (/update admin\.site_settings set home_music_track_id = null where home_music_track_id/.test(text)) {
      if (settings.home === values[0]) settings.home = null;
      return [];
    }
    if (/update admin\.site_settings set home_music_track_id = \$1/.test(text)) { settings.home = values[0]; return []; }
    if (/update admin\.site_settings set home_music_track_id = null/.test(text)) { settings.home = null; return []; }
    if (/select home_music_track_id/.test(text)) return [{ home_music_track_id: settings.home }];
    throw new Error(`unexpected sql: ${text}`);
  };
  return { db, tracks, settings };
}

const input = (n) => ({ id: id(n), title: `Track ${n}`, sizeBytes: 1000 + n, createdBy: "admin-1" });

test("tracks are listed newest first with camelCase fields", async () => {
  const { db } = fakeDb();
  await createTrack(input(1), db);
  await createTrack(input(2), db);
  const list = await listTracks(db);
  assert.deepEqual(list.map((t) => t.id), [id(2), id(1)]);
  assert.equal(list[0].sizeBytes, 1002);
  assert.equal(typeof list[0].createdAt, "string");
});

test("the 31st track is refused with 'full' and nothing is added", async () => {
  const { db, tracks } = fakeDb();
  for (let n = 1; n <= 30; n++) assert.notEqual(await createTrack(input(n), db), "full");
  assert.equal(await createTrack(input(31), db), "full");
  assert.equal(tracks.length, 30);
});

test("deleting a track clears the homepage choice only when it was that track", async () => {
  const { db, settings } = fakeDb();
  await createTrack(input(1), db);
  await createTrack(input(2), db);
  await setHomeMusic(id(1), db);
  assert.equal(await deleteTrack(id(2), db), true);
  assert.equal(settings.home, id(1));
  assert.equal(await deleteTrack(id(1), db), true);
  assert.equal(settings.home, null);
});

test("deleting something that is not there, or is not an id, reports false without touching the database", async () => {
  const { db } = fakeDb();
  assert.equal(await deleteTrack(id(9), db), false);
  assert.equal(await deleteTrack("../../etc/passwd", async () => { throw new Error("must not query"); }), false);
});

test("the homepage track can be set, read, and cleared; an unknown id returns 'unknown' and changes nothing", async () => {
  const { db } = fakeDb();
  await createTrack(input(1), db);
  assert.deepEqual(await getHomeMusic(db), { trackId: null });
  assert.deepEqual(await setHomeMusic(id(1), db), { trackId: id(1) });
  assert.equal(await setHomeMusic(id(7), db), "unknown");
  assert.deepEqual(await getHomeMusic(db), { trackId: id(1) });
  assert.deepEqual(await setHomeMusic(null, db), { trackId: null });
});
