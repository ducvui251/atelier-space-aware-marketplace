import assert from "node:assert/strict";
import test from "node:test";
import { Pool } from "pg";

test("each service role reads its own schema and is denied every other service schema", async () => {
  const tables = { account: "users", catalog_discovery: "artwork_read_models", artist_artwork: "artworks", commerce: "orders", recommendation: "follows", verification: "artwork_verifications", room_preview: "rooms", admin: "complaints" };
  const base = new URL(process.env.ARTWORK_TEST_DATABASE_URL);
  assert.equal(base.pathname, "/atelier_test");
  for (const [schema, table] of Object.entries(tables)) {
    const connection = new URL(base);
    connection.username = `${schema}_service`;
    connection.password = `${schema}_service_dev_pw`;
    const pool = new Pool({ connectionString: connection.href });
    try {
      await pool.query(`select 1 from ${schema}.${table} limit 1`);
      for (const [other, otherTable] of Object.entries(tables)) {
        if (other === schema) continue;
        await assert.rejects(pool.query(`select 1 from ${other}.${otherTable} limit 1`), (error) => error.code === "42501", `${schema} must not access ${other}`);
      }
    } finally { await pool.end(); }
  }
});
