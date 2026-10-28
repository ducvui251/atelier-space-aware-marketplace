import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

test("placement insert persists every field and supports default values", {
  skip: process.env.ROOM_PREVIEW_PERSISTENCE_TEST !== "true",
}, async () => {
  // One connection keeps repository calls inside the rollback-only transaction.
  process.env.DB_POOL_MAX = "1";
  const { getPool } = await import("@atelier/persistence");
  const { createExhibitionPlacement, findExhibitionPlacement } = await import("../src/infrastructure/exhibition-repository.ts");
  const pool = getPool();
  let placementId;
  try {
    await pool.query("BEGIN");
    const { rows } = await pool.query("select id from room_preview.exhibitions where exhibition_type = 'individual' limit 1");
    assert.ok(rows[0], "Requires a local individual exhibition fixture");
    const exhibitionId = rows[0].id;
    const input = {
      artworkId: randomUUID(), positionX: 1.25, positionY: 2.5, positionZ: -3.75,
      rotationX: 10, rotationY: 90, rotationZ: 5, scale: 1.5,
      wallId: `test-${randomUUID()}`, frameStyle: "gold", order: 7,
    };
    const placement = await createExhibitionPlacement(exhibitionId, input);
    placementId = placement.id;
    for (const [key, value] of Object.entries(input)) assert.equal(placement[key], value, key);
    assert.deepEqual(await findExhibitionPlacement(exhibitionId, placement.id), placement);
    const defaults = await createExhibitionPlacement(exhibitionId, { artworkId: randomUUID() });
    assert.equal(defaults.scale, 1);
    for (const key of ["positionX", "positionY", "positionZ", "rotationX", "rotationY", "rotationZ"]) assert.equal(defaults[key], 0, key);
  } finally {
    await pool.query("ROLLBACK");
    if (placementId) {
      const { rows } = await pool.query("select id from room_preview.exhibition_placements where id = $1", [placementId]);
      assert.equal(rows.length, 0, "Test placement must not survive rollback");
    }
    await pool.end();
  }
});
