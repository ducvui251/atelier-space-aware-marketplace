import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { getPool, query } from "@atelier/persistence";
import { declareConsumerQueue } from "../../../packages/events/src/broker.ts";

assert.equal(new URL(process.env.DATABASE_URL).pathname, "/atelier_scale_test");
assert.equal(process.env.EVENT_EXCHANGE, "atelier.scale-test.events.v1");
const queue = "atelier.catalog-discovery.v1";
const { connection, channel } = await declareConsumerQueue(process.env.EVENT_BROKER_URL, process.env.EVENT_EXCHANGE, queue, ["artwork.published", "artwork.verified", "artwork.reserved", "artwork.sold"]);
try {
  assert.equal((await channel.checkQueue(queue)).consumerCount, 2);
  const id = randomUUID();
  const artworkId = "50000000-0000-4000-8000-000000000001";
  const event = { id, type: "ArtworkVerified", version: "v1", occurredAt: new Date().toISOString(), correlationId: randomUUID(), producer: "scale-test", payload: { artworkId, status: "verified" } };
  for (let index = 0; index < 20; index++) channel.publish(process.env.EVENT_EXCHANGE, "artwork.verified", Buffer.from(JSON.stringify(event)), { persistent: true });
  let observed = false;
  for (let attempt = 0; attempt < 100; attempt++) {
    const rows = await query("select count(*)::int as count from catalog_discovery.processed_events where event_id = $1", [id]);
    if (rows[0].count === 1 && (await channel.checkQueue(queue)).messageCount === 0) { observed = true; break; }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  assert(observed, "duplicate deliveries must commit one dedup claim and drain");
  assert.equal((await channel.checkQueue(`${queue}.dlq`)).messageCount, 0);
  const rows = await query("select payload from catalog_discovery.artwork_read_models where id = $1", [artworkId]);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].payload.availability, "available");
  assert.equal(rows[0].payload.verificationStatus, "verified");
  console.log(JSON.stringify({ consumers: 2, duplicateDeliveries: 20, dedupClaims: 1, dlq: 0, artworkId, availability: "available" }));
} finally {
  await channel.close();
  await connection.close();
  await getPool().end();
}
