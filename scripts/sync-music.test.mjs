import assert from "node:assert/strict";
import test from "node:test";
import { buildSelectionSql, buildUpsertSql, needsCopy } from "./sync-music.mjs";

const a = "00000000-0000-4000-8000-00000000000a";
const b = "00000000-0000-4000-8000-00000000000b";
const track = (id, title = "Air") => ({ id, title, sizeBytes: 7_000_000, createdBy: "admin-1" });

test("every track becomes an upsert keyed by id, so running it twice changes nothing", () => {
  const sql = buildUpsertSql([track(a), track(b, "Nocturne")]);
  assert.equal((sql.match(/insert into admin\.music_tracks/g) ?? []).length, 2);
  assert.match(sql, /on conflict \(id\) do update set title = excluded\.title, size_bytes = excluded\.size_bytes/);
  assert.equal(buildUpsertSql([track(a), track(b, "Nocturne")]), sql);
});

test("a quote in a title is escaped and cannot end the string", () => {
  const sql = buildUpsertSql([track(a, "O'Brien'); drop table admin.music_tracks; --")]);
  assert.match(sql, /'O''Brien''\); drop table admin\.music_tracks; --'/);
});

test("an id that is not a UUID is refused before any SQL is built", () => {
  assert.throws(() => buildUpsertSql([track("1; drop table x")]));
  assert.throws(() => buildSelectionSql([{ slug: "s", trackId: "nope" }], null, { home: false, selections: true }));
  assert.equal(buildUpsertSql([]), "");
});

test("a file is copied when the other machine lacks it or holds a different size, not when it is identical", () => {
  const remote = new Map([[a, 7_000_000], [b, 123]]);
  assert.equal(needsCopy({ id: a, sizeBytes: 7_000_000 }, remote), false);
  assert.equal(needsCopy({ id: b, sizeBytes: 6_000_000 }, remote), true);
  assert.equal(needsCopy({ id: "c", sizeBytes: 1 }, remote), true);
});

test("the homepage track and the per-exhibition choices are only written when their flag is given", () => {
  const selections = [{ slug: "spring", trackId: a }];
  assert.equal(buildSelectionSql(selections, a, { home: false, selections: false }), "");
  const home = buildSelectionSql(selections, a, { home: true, selections: false });
  assert.match(home, /update admin\.site_settings set home_music_track_id = '0000/);
  assert.doesNotMatch(home, /room_preview\.exhibitions/);
  const both = buildSelectionSql(selections, null, { home: true, selections: true });
  assert.match(both, /set home_music_track_id = null/);
  assert.match(both, /update room_preview\.exhibitions set music_track_id = '0000[^']*'::uuid where slug = 'spring'/);
});

test("a slug with a quote is escaped", () => {
  assert.match(buildSelectionSql([{ slug: "it's", trackId: a }], null, { home: false, selections: true }), /where slug = 'it''s'/);
});
