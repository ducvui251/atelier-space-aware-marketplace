import assert from "node:assert/strict";
import test from "node:test";
import { randomUUID } from "node:crypto";
import { fork } from "node:child_process";
import { once } from "node:events";
import amqp from "amqplib";
import { getPool, query } from "@atelier/persistence";
import { replayDeadLetter } from "../src/replay.ts";

async function waitFor(check) {
  for (let i = 0; i < 100; i++) {
    if (await check()) return;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error("Integration condition did not become true within 10 seconds");
}

test("real RabbitMQ redelivery/concurrent duplicates create one notification; failed mutations roll back into DLQ", async (t) => {
  assert.equal(new URL(process.env.DATABASE_URL).pathname, "/atelier_test");
  const connection = await amqp.connect(process.env.EVENT_BROKER_URL);
  const channel = await connection.createConfirmChannel();
  const queue = `integration.admin.${randomUUID()}`;
  const worker = fork(new URL("./worker.mjs", import.meta.url), { env: { ...process.env, TEST_QUEUE: queue }, execArgv: ["--experimental-strip-types"], stdio: ["ignore", "inherit", "inherit", "ipc"] });
  t.after(async () => {
    if (worker.exitCode === null && worker.signalCode === null) {
      const stopped = once(worker, "exit");
      worker.kill();
      await stopped;
    }
    await channel.deleteQueue(queue);
    await channel.deleteQueue(`${queue}.dlq`);
    await channel.close();
    await connection.close();
    await getPool().end();
  });
  await Promise.race([once(worker, "message"), new Promise((_resolve, reject) => setTimeout(() => reject(new Error("Consumer startup timed out")), 15000).unref())]);
  const id = randomUUID();
  const publish = async (event) => {
    channel.publish("integration.events", "integration.event", Buffer.from(JSON.stringify(event)), { persistent: true });
    await channel.waitForConfirms();
  };
  const event = { id, type: "IntegrationEvent", payload: {} };
  await Promise.all(Array.from({ length: 20 }, () => publish(event)));
  await waitFor(async () => (await query("select count(*)::int as n from admin.processed_events where event_id = $1", [id]))[0].n === 1);
  await publish(event);
  await waitFor(async () => (await channel.checkQueue(queue)).messageCount === 0);
  assert.equal((await query("select count(*)::int as n from admin.notifications where title = $1", [id]))[0].n, 1);
  const failedId = randomUUID();
  await publish({ ...event, id: failedId, payload: { fail: true } });
  await waitFor(async () => (await channel.checkQueue(`${queue}.dlq`)).messageCount > 0);
  assert.equal((await query("select count(*)::int as n from admin.notifications where title = $1", [failedId]))[0].n, 0);
  assert.equal((await query("select count(*)::int as n from admin.processed_events where event_id = $1", [failedId]))[0].n, 0);
  const unrelatedId = randomUUID();
  await publish({ ...event, id: unrelatedId, payload: { fail: true } });
  await waitFor(async () => (await channel.checkQueue(`${queue}.dlq`)).messageCount >= 2);
  const repaired = once(worker, "message");
  worker.send("repair");
  await repaired;
  assert.equal(await replayDeadLetter({ brokerUrl: process.env.EVENT_BROKER_URL, exchange: "integration.events", queue: `${queue}.dlq`, eventId: failedId }), true);
  await waitFor(async () => (await query("select count(*)::int as n from admin.notifications where title = $1", [failedId]))[0].n === 1);
  assert.equal((await channel.checkQueue(`${queue}.dlq`)).messageCount, 1);
  const repairedId = randomUUID();
  channel.sendToQueue(`${queue}.dlq`, Buffer.from("null"));
  channel.sendToQueue(`${queue}.dlq`, Buffer.from(JSON.stringify({ ...event, id: repairedId })));
  await channel.waitForConfirms();
  assert.equal(await replayDeadLetter({ brokerUrl: process.env.EVENT_BROKER_URL, exchange: "integration.events", queue: `${queue}.dlq`, eventId: repairedId }), true);
  await waitFor(async () => (await query("select count(*)::int n from admin.notifications where title=$1", [repairedId]))[0].n === 1);
  assert.equal((await channel.checkQueue(`${queue}.dlq`)).messageCount, 2);
  assert.equal((await query("select count(*)::int n from admin.notifications where title=$1", [unrelatedId]))[0].n, 0);
  await channel.assertExchange("integration.unbound", "topic", { durable: true });
  await assert.rejects(replayDeadLetter({ brokerUrl: process.env.EVENT_BROKER_URL, exchange: "integration.unbound", queue: `${queue}.dlq`, eventId: unrelatedId }), /no destination queue/);
  assert.equal((await channel.checkQueue(`${queue}.dlq`)).messageCount, 2);
});
