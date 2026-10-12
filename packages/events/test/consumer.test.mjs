import assert from "node:assert/strict";
import test from "node:test";
import { EventEmitter } from "node:events";
import amqp from "amqplib";
import { getPool } from "@atelier/persistence";
import { consumeEvents } from "../src/consumer.ts";

test("consumer rejects an unsafe schema before connecting", async () => {
  await assert.rejects(consumeEvents({ dedupSchema: "admin;drop" }), /Invalid dedup schema/);
});

test("consumer claims and applies in one transaction; ACK follows commit and failure rolls back", async (t) => {
  const previous = process.env.DATABASE_URL;
  process.env.DATABASE_URL = "postgres://unit:unit@localhost/unit";
  const pool = getPool();
  t.after(async () => { await pool.end(); if (previous === undefined) delete process.env.DATABASE_URL; else process.env.DATABASE_URL = previous; });
  const calls = [];
  let duplicate = false;
  let fail = false;
  let externalFailure = false;
  let receive;
  const client = {
    query: async (sql) => {
      calls.push(sql.startsWith("insert") ? "claim" : sql);
      return { rows: duplicate ? [] : [{ event_id: "event" }] };
    },
    release: () => calls.push("release"),
  };
  t.mock.method(pool, "connect", async () => client);
  const connection = new EventEmitter();
  const channel = {
    assertExchange: async () => {}, assertQueue: async () => {}, bindQueue: async () => {}, prefetch: () => {},
    consume: async (_queue, callback) => { receive = callback; },
    ack: () => calls.push("ACK"), nack: () => calls.push("NACK"),
  };
  connection.createChannel = async () => channel;
  t.mock.method(amqp, "connect", async () => connection);
  await consumeEvents({
    brokerUrl: "amqp://unit", exchange: "unit", queue: "unit", routingKeys: ["artwork.*"], dedupSchema: "admin",
    handler: async (_event, actualClient) => { assert.equal(actualClient, client); await actualClient.query("mutation"); if (fail) throw new Error("failure after mutation"); },
    afterCommit: () => { calls.push("external"); if (externalFailure) throw new Error("external failure"); return Promise.resolve(); },
  });
  const message = { content: Buffer.from(JSON.stringify({ id: "event", type: "ArtworkVerified" })) };
  await receive(message);
  assert.deepEqual(calls, ["BEGIN", "claim", "mutation", "COMMIT", "release", "ACK", "external"]);
  calls.length = 0;
  duplicate = true;
  await receive(message);
  assert.deepEqual(calls, ["BEGIN", "claim", "COMMIT", "release", "ACK"]);
  calls.length = 0;
  duplicate = false;
  fail = true;
  await receive(message);
  assert.deepEqual(calls, ["BEGIN", "claim", "mutation", "ROLLBACK", "release", "NACK"]);
  calls.length = 0;
  fail = false;
  externalFailure = true;
  await receive(message);
  assert.deepEqual(calls, ["BEGIN", "claim", "mutation", "COMMIT", "release", "ACK", "external"]);
  t.mock.method(channel, "ack", () => { throw new Error("Channel closed during ACK"); });
  t.mock.method(channel, "nack", () => { throw new Error("Channel already closed"); });
  await assert.doesNotReject(() => receive(message));
});
