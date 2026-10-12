import assert from "node:assert/strict";
import test from "node:test";
import { randomUUID } from "node:crypto";
import net from "node:net";
import { fork } from "node:child_process";
import { once } from "node:events";
import amqp from "amqplib";
import { getPool, query } from "@atelier/persistence";
import { resetExhaustedOutbox } from "../src/replay.ts";

async function waitFor(check) {
  for (let i=0; i<150; i++) { if(await check()) return; await new Promise(resolve=>setTimeout(resolve,100)); }
  throw new Error("Broker recovery condition timed out");
}

test("outbox survives a real broker transport outage and consumer reconnect delivers each event once", async t => {
  process.env.DATABASE_URL = process.env.COMMERCE_TEST_DATABASE_URL;
  assert.equal(new URL(process.env.DATABASE_URL).pathname,"/atelier_test");
  const broker = new URL(process.env.EVENT_BROKER_URL);
  let offline=false, readyCount=0;
  const sockets=new Set();
  const proxy=net.createServer(client=>{
    if(offline) return client.destroy();
    const upstream=net.connect(Number(broker.port),broker.hostname);
    sockets.add(client); sockets.add(upstream);
    client.pipe(upstream); upstream.pipe(client);
    client.on("error",()=>upstream.destroy()); upstream.on("error",()=>client.destroy());
    client.on("close",()=>{sockets.delete(client);upstream.destroy();}); upstream.on("close",()=>{sockets.delete(upstream);client.destroy();});
  });
  proxy.listen(0,"127.0.0.1"); await once(proxy,"listening");
  const proxied=new URL(broker); proxied.hostname="127.0.0.1"; proxied.port=String(proxy.address().port);
  const queue=`integration.recovery.${randomUUID()}`;
  const worker=fork(new URL("./worker.mjs",import.meta.url),{env:{...process.env,DATABASE_URL:process.env.ADMIN_TEST_DATABASE_URL,EVENT_BROKER_URL:proxied.href,TEST_QUEUE:queue},execArgv:["--experimental-strip-types"],stdio:["ignore","inherit","inherit","ipc"]});
  worker.on("message",()=>readyCount++);
  const publisher=fork(new URL("./outbox-worker.mjs",import.meta.url),{env:{...process.env,EVENT_BROKER_URL:proxied.href},execArgv:["--experimental-strip-types"],stdio:["ignore","inherit","inherit","ipc"]});
  const connection=await amqp.connect(broker.href), channel=await connection.createChannel();
  t.after(async()=>{
    for(const child of [worker,publisher]) { if(child.exitCode===null&&child.signalCode===null){const exited=once(child,"exit");child.kill();await exited;} }
    for(const socket of sockets) socket.destroy();
    await new Promise(resolve=>proxy.close(resolve));
    await channel.deleteQueue(queue); await channel.deleteQueue(`${queue}.dlq`); await channel.close(); await connection.close(); await getPool().end();
  });
  await waitFor(()=>readyCount===1);
  const insert=async id=>query("insert into commerce.event_outbox(id,event_type,aggregate_id,correlation_id,payload) values($1,'IntegrationEvent',$2,$3,'{}')",[id,randomUUID(),randomUUID()]);
  const first=randomUUID(); await insert(first);
  await waitFor(async()=>(await query("select published_at from commerce.event_outbox where id=$1",[first]))[0].published_at!==null);
  offline=true; for(const socket of sockets) socket.destroy();
  const pending=randomUUID(); await insert(pending);
  await new Promise(resolve=>setTimeout(resolve,400));
  assert.equal((await query("select published_at from commerce.event_outbox where id=$1",[pending]))[0].published_at,null);
  offline=false;
  await waitFor(()=>readyCount>=2);
  await waitFor(async()=>(await query("select published_at from commerce.event_outbox where id=$1",[pending]))[0].published_at!==null);
  const exhausted = randomUUID(), unrelated = randomUUID();
  for (const id of [exhausted, unrelated]) await query("insert into commerce.event_outbox(id,event_type,aggregate_id,correlation_id,payload,attempts,last_error) values($1,'IntegrationEvent',$2,$3,'{}',10,'Injected exhaustion')",[id,randomUUID(),randomUUID()]);
  assert.equal(await resetExhaustedOutbox("commerce",exhausted),true);
  await waitFor(async()=>(await query("select published_at from commerce.event_outbox where id=$1",[exhausted]))[0].published_at!==null);
  assert.equal((await query("select attempts from commerce.event_outbox where id=$1",[unrelated]))[0].attempts,10);
  // Read the consumer's schema with its owning role, never the Commerce role.
  const adminConnection=process.env.ADMIN_TEST_DATABASE_URL;
  const {Pool}=await import("pg");
  const admin=new Pool({connectionString:adminConnection});
  try {
    await waitFor(async()=>(await admin.query("select count(*)::int n from admin.notifications where title=$1",[pending])).rows[0].n===1);
    assert.equal((await admin.query("select count(*)::int n from admin.notifications where title=$1",[first])).rows[0].n,1);
  } finally {await admin.end();}
});
