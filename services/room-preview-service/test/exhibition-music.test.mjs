import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

test("an exhibition keeps the music track chosen for it and gives it up when cleared", {
  skip: process.env.ROOM_PREVIEW_PERSISTENCE_TEST !== "true",
}, async () => {
  // One connection keeps repository calls inside the rollback-only transaction.
  process.env.DB_POOL_MAX = "1";
  const { getPool } = await import("@atelier/persistence");
  const { findExhibitionById, updateExhibition } = await import("../src/infrastructure/exhibition-repository.ts");
  const pool = getPool();
  try {
    await pool.query("BEGIN");
    const { rows } = await pool.query("select id from room_preview.exhibitions where exhibition_type = 'individual' limit 1");
    assert.ok(rows[0], "Requires a local individual exhibition fixture");
    const id = rows[0].id;
    const track = randomUUID();

    const set = await updateExhibition(id, { musicTrackId: track });
    assert.equal(set.musicTrackId, track);
    assert.equal((await findExhibitionById(id)).musicTrackId, track);

    const cleared = await updateExhibition(id, { musicTrackId: null });
    assert.equal("musicTrackId" in cleared, false);
    assert.equal("musicTrackId" in (await findExhibitionById(id)), false);
  } finally {
    await pool.query("ROLLBACK");
    await pool.end();
  }
});
