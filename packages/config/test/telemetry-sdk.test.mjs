import assert from "node:assert/strict";
import test from "node:test";
import { createServer, get } from "node:http";
import { once } from "node:events";
test("real SDK preserves W3C parents and safe attributes; exporter outage does not stop requests", async t => {
  const payloads = [];
  const collector = createServer(async (req,res) => {
    const chunks=[]; for await (const chunk of req) chunks.push(chunk);
    payloads.push(JSON.parse(Buffer.concat(chunks).toString())); res.end("{}");
  });
  collector.listen(0,"127.0.0.1"); await once(collector,"listening");
  process.env.ATELIER_TELEMETRY_ENABLED="true";
  const portServer=createServer(); portServer.listen(0,"127.0.0.1"); await once(portServer,"listening");
  const metricsPort=portServer.address().port; await new Promise(r=>portServer.close(r));
  process.env.OTEL_METRICS_PORT=String(metricsPort);
  process.env.OTEL_METRICS_HOST="127.0.0.1";
  process.env.OTEL_EXPORTER_OTLP_TRACES_ENDPOINT=`http://127.0.0.1:${collector.address().port}/v1/traces`;

  const {shutdownTelemetry}=await import("../src/instrumentation.ts");
  const {createServiceServer,writeServiceJson}=await import("../src/http.ts");
  const {createLogger}=await import("../src/logger.ts");
  const {trace,SpanStatusCode}=await import("@opentelemetry/api");
  const logs=[]; t.mock.method(console,"log", line=>logs.push(line));
  const server=createServiceServer({name:"telemetry-test",version:"test",internalToken:"secret",health:()=>({status:"ok"}),routes:{
    "GET /v1/artist-artwork/artworks/:id":async ({response,correlationId})=>{
      trace.getActiveSpan().setAttribute("db.statement","private-payment");
      trace.getActiveSpan().addEvent("private-payment");
      trace.getActiveSpan().setStatus({code:SpanStatusCode.OK,message:"private-payment"});
      await new Promise(r=>setTimeout(r,60)); createLogger("test").info("request",{correlationId}); writeServiceJson(response,200,{ok:true},correlationId);
    },
    "GET /v1/artist-artwork/artworks/static":async ({response,correlationId})=>writeServiceJson(response,200,{static:true},correlationId),
  }});
  server.listen(0,"127.0.0.1"); await once(server,"listening");
  process.env.ARTIST_ARTWORK_SERVICE_URL=`http://127.0.0.1:${server.address().port}`;
  t.after(async()=>{await shutdownTelemetry();server.closeAllConnections();await new Promise(r=>server.close(r));if(collector.listening){collector.closeAllConnections();await new Promise(r=>collector.close(r));}});
  const url=`http://127.0.0.1:${server.address().port}/v1/artist-artwork/artworks/private-id?token=private-token`;
  const headers={"x-service-token":"secret","x-correlation-id":"correlation","traceparent":"00-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa-bbbbbbbbbbbbbbbb-01"};
  const incomingStatus = await new Promise((resolve,reject)=>{
    get(url,{headers},res=>{res.resume();res.on("end",()=>resolve(res.statusCode));}).on("error",reject);
  });
  assert.equal(incomingStatus,200);
  for(let i=0;i<30&&!payloads.length;i++)await new Promise(r=>setTimeout(r,100));
  const spans=payloads.flatMap(p=>p.resourceSpans.flatMap(r=>r.scopeSpans.flatMap(s=>s.spans)));
  const serverSpan=spans.find(s=>s.kind===2);
  assert.ok(serverSpan);
  assert.equal(serverSpan.traceId,"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa");
  assert.equal(serverSpan.parentSpanId,"bbbbbbbbbbbbbbbb");
  assert.ok(BigInt(serverSpan.endTimeUnixNano)-BigInt(serverSpan.startTimeUnixNano)>=50_000_000n);
  assert.match(logs.find(line=>line.includes('"message":"request"')),/"traceId".*"spanId"/);
  const serialized=JSON.stringify(payloads);
  for(const secret of ["private-id","private-token","private-payment","x-service-token","db.statement"])assert.ok(!serialized.includes(secret));
  const metrics=await fetch(`http://127.0.0.1:${metricsPort}/metrics`).then(r=>r.text());
  assert.match(metrics,/atelier_http_duration_seconds_bucket/);assert.ok(!metrics.includes("private-id"));
  assert.deepEqual(await fetch(`http://127.0.0.1:${server.address().port}/v1/artist-artwork/artworks/static`,{headers}).then(r=>r.json()),{static:true});
  await new Promise(r=>collector.close(r));
  assert.equal((await fetch(url,{headers})).status,200);
});
