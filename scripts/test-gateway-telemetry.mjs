import assert from "node:assert/strict";
import { createServer } from "node:http";
import { once } from "node:events";
import { spawn } from "node:child_process";
import { createRequire } from "node:module";

const app = new URL("../apps/web-gateway/",import.meta.url);
const require = createRequire(new URL("package.json",app));
const batches=[];
const collector=createServer(async (req,res)=>{
  const parts=[];for await(const part of req)parts.push(part);
  batches.push(JSON.parse(Buffer.concat(parts)));res.end("{}");
});
collector.listen(0,"127.0.0.1");await once(collector,"listening");
const reserve=createServer();reserve.listen(0,"127.0.0.1");await once(reserve,"listening");
const metricsPort=reserve.address().port;await new Promise(r=>reserve.close(r));
const env={...process.env,ATELIER_TELEMETRY_ENABLED:"true",OTEL_SERVICE_NAME:"web-gateway",OTEL_METRICS_HOST:"127.0.0.1",OTEL_METRICS_PORT:String(metricsPort),OTEL_EXPORTER_OTLP_TRACES_ENDPOINT:`http://127.0.0.1:${collector.address().port}/v1/traces`,ATELIER_INTERNAL_SERVICE_TOKEN:"isolated-next-token",ATELIER_PRINCIPAL_SIGNING_SECRET:"isolated-next-secret"};
for(const name of ["ACCOUNT","CATALOG_DISCOVERY","ARTIST_ARTWORK","COMMERCE","RECOMMENDATION","VERIFICATION","ROOM_PREVIEW","ADMIN"])env[`${name}_SERVICE_URL`]="http://127.0.0.1:1";
const child=spawn(process.execPath,[require.resolve("next/dist/bin/next"),"start","-p","4300","-H","127.0.0.1"],{cwd:app,env,stdio:["ignore","pipe","pipe"]});
let diagnostics="";child.stdout.on("data",part=>diagnostics+=part);child.stderr.on("data",part=>diagnostics+=part);
try {
  for(let i=0;i<100;i++){
    if(child.exitCode!==null)throw new Error(`Next exited before readiness: ${diagnostics}`);
    if(await fetch("http://127.0.0.1:4300/api/health").then(()=>true).catch(()=>false))break;
    await new Promise(r=>setTimeout(r,100));if(i===99)throw new Error("Next did not listen");
  }
  const response=await fetch("http://127.0.0.1:4300/api/artworks?token=private-query",{headers:{traceparent:"00-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa-bbbbbbbbbbbbbbbb-01"}});
  assert.ok(response.status>=500);
  for(let i=0;i<50;i++){
    if(batches.flatMap(b=>b.resourceSpans.flatMap(r=>r.scopeSpans.flatMap(s=>s.spans))).some(s=>s.traceId==="aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"))break;
    await new Promise(r=>setTimeout(r,100));
  }
  const spans=batches.flatMap(b=>b.resourceSpans.flatMap(r=>r.scopeSpans.flatMap(s=>s.spans)));
  assert.ok(spans.some(s=>s.kind===2&&s.traceId==="aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"),`Missing Next server span: ${diagnostics}`);
  assert.ok(spans.some(s=>s.kind===3&&s.status.code===2),"Missing failed Gateway client span");
  assert.ok(!JSON.stringify(batches).includes("private-query"));
  const metrics=await fetch(`http://127.0.0.1:${metricsPort}/metrics`).then(r=>r.text());
  assert.match(metrics,/atelier_http_requests_total/);
  assert.ok(!metrics.includes("private-query"));
  console.log("Next production telemetry passed: server spans, internal client failures, W3C context, safe metrics.");
} finally {
  const exited=child.exitCode===null?once(child,"exit"):Promise.resolve();child.kill();await exited;
  collector.closeAllConnections();await new Promise(r=>collector.close(r));
}
