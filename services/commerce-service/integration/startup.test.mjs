import assert from "node:assert/strict";
import test from "node:test";
import { fork } from "node:child_process";
import { once } from "node:events";
import { randomUUID } from "node:crypto";

test("production Commerce entry point starts with database readiness and authenticated business routes", async t => {
  assert.equal(new URL(process.env.COMMERCE_TEST_DATABASE_URL).pathname,"/atelier_test");
  const child=fork(new URL("../src/start.ts",import.meta.url), {env:{...process.env,DATABASE_URL:process.env.COMMERCE_TEST_DATABASE_URL,COMMERCE_PORT:"4204",EVENT_BROKER_URL:""},execArgv:["--experimental-strip-types"],stdio:"inherit"});
  t.after(async()=>{if(child.exitCode===null&&child.signalCode===null){const exited=once(child,"exit");child.kill();await exited;}});
  for(let i=0;i<100;i++){
    if(await fetch("http://127.0.0.1:4204/ready").then(r=>r.ok).catch(()=>false)) break;
    if(i===99) throw new Error("Production entry point did not become ready");
    await new Promise(resolve=>setTimeout(resolve,100));
  }
  const path=`http://127.0.0.1:4204/v1/commerce/cart?buyerId=${randomUUID()}`;
  assert.equal((await fetch(path)).status,401);
  const response=await fetch(path,{headers:{"x-service-token":process.env.ATELIER_INTERNAL_SERVICE_TOKEN}});
  assert.equal(response.status,200);
  assert.deepEqual(await response.json(),{artworkIds:[]});
});
