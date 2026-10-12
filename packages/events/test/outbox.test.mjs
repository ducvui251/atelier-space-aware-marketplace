import assert from "node:assert/strict";
import test from "node:test";
import { writeOutboxEvent } from "../src/outbox.ts";
import { routingKeyFor } from "../src/broker.ts";

test("outbox writes use the caller transaction and propagate failures", async () => {
  const input = { type: "ArtworkVerified", aggregateId: "artwork", correlationId: "correlation", payload: { status: "verified" } };
  const calls = [];
  await writeOutboxEvent({ query: async (...args) => calls.push(args) }, "artist_artwork", input);
  assert.match(calls[0][0], /insert into artist_artwork.event_outbox/);
  assert.deepEqual(calls[0][1], [input.type, input.aggregateId, input.correlationId, JSON.stringify(input.payload)]);
  const failure = new Error("write failed");
  await assert.rejects(writeOutboxEvent({ query: async () => { throw failure; } }, "artist_artwork", input), (e) => e === failure);
  assert.equal(routingKeyFor("ArtworkVerified"), "artwork.verified");
});
