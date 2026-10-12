import assert from "node:assert/strict";

async function waitFor(url, predicate, options) {
  for (let i=0; i<60; i++) {
    const body = await fetch(url, options).then(r=>r.json()).catch(()=>null);
    if (body && predicate(body)) return body;
    await new Promise(r=>setTimeout(r,1000));
  }
  throw new Error(`Telemetry not ready: ${new URL(url).pathname}`);
}

const trace = await waitFor("http://tempo:3200/api/traces/11111111111111111111111111111111", body => body.batches?.length || body.resourceSpans?.length);
const batches = trace.batches ?? trace.resourceSpans;
const services = new Set(batches.flatMap(batch => batch.resource.attributes.filter(a=>a.key==="service.name").map(a=>a.value.stringValue)));
for (const service of ["web-gateway","commerce","artist-artwork"]) assert.ok(services.has(service),`Missing ${service} checkout span`);
const spans = batches.flatMap(batch => (batch.scopeSpans ?? batch.instrumentationLibrarySpans).flatMap(scope => scope.spans));
const spanIds = new Set(spans.map(span=>span.spanId));
for(const batch of batches) {
  const name=batch.resource.attributes.find(a=>a.key==="service.name")?.value.stringValue;
  if(!["commerce","artist-artwork"].includes(name))continue;
  const server=(batch.scopeSpans??batch.instrumentationLibrarySpans).flatMap(scope=>scope.spans).find(span=>span.kind==="SPAN_KIND_SERVER");
  assert.ok(server && spanIds.has(server.parentSpanId),`Missing cross-service parent for ${name}`);
}
const slow = spans.find(span=>span.name==="stripe.checkout");
assert.ok(slow && BigInt(slow.endTimeUnixNano)-BigInt(slow.startTimeUnixNano)>=100_000_000n,"Slow Stripe dependency must be identifiable");
const failureTrace = await waitFor("http://tempo:3200/api/traces/44444444444444444444444444444444", body=>body.batches?.length||body.resourceSpans?.length);
const failures = (failureTrace.batches ?? failureTrace.resourceSpans).flatMap(batch => (batch.scopeSpans ?? batch.instrumentationLibrarySpans).flatMap(scope=>scope.spans));
assert.ok(failures.some(span=>span.name==="stripe.checkout" && span.status?.code==="STATUS_CODE_ERROR"),"Stripe outage must mark its dependency span as failed");
assert.ok(failures.some(span=>span.kind==="SPAN_KIND_CLIENT" && span.name.includes("reservations") && span.status?.code==="STATUS_CODE_ERROR"),"Artist inventory outage must mark its client span as failed");
const serialized = JSON.stringify(trace);
for (const secret of ["isolated-integration-token","isolated-integration-principal","fullName","postalCode","db.statement"]) assert.ok(!serialized.includes(secret),`Telemetry leaked ${secret}`);
const query = async expression => (await waitFor(`http://prometheus:9090/api/v1/query?query=${encodeURIComponent(expression)}`, b=>b.status==="success"&&b.data.result.length)).data.result;
// The checkout worker has exited; inspect its final scrape rather than a stale instant series.
await query("last_over_time(atelier_http_requests_total[5m])");
await query("last_over_time(atelier_db_pool_connections[5m])");
await query("last_over_time(atelier_outbox_pending[5m])");
await query("last_over_time(atelier_outbox_exhausted[5m]) > 0");
await query("last_over_time(atelier_process_memory_bytes[5m])");
const brokerAuth = `Basic ${Buffer.from("integration_test:isolated_broker_password").toString("base64")}`;
const queue = await fetch("http://message-broker:15672/api/queues/%2F/atelier.telemetry-test.dlq",{method:"PUT",headers:{authorization:brokerAuth,"content-type":"application/json"},body:JSON.stringify({durable:true,arguments:{}})});
assert.ok(queue.ok,"Synthetic queue should be created in the isolated broker");
const publication=await fetch("http://message-broker:15672/api/exchanges/%2F/amq.default/publish",{method:"POST",headers:{authorization:brokerAuth,"content-type":"application/json"},body:JSON.stringify({properties:{},routing_key:"atelier.telemetry-test.dlq",payload:"synthetic telemetry fixture",payload_encoding:"string"})}).then(r=>r.json());
assert.equal(publication.routed,true);
await query('rabbitmq_queue_messages{queue="atelier.telemetry-test.dlq"} >= 1');
await query('ALERTS{alertname="DeadLetters"}');
const rules = await waitFor("http://prometheus:9090/api/v1/rules", b=>b.data?.groups?.length);
assert.equal(rules.data.groups.flatMap(g=>g.rules).length,5);
const authorization = `Basic ${Buffer.from("admin:isolated-grafana-password").toString("base64")}`;
const dashboard = await waitFor("http://grafana:3000/api/dashboards/uid/atelier", b=>b.dashboard?.panels?.length,{headers:{authorization}});
assert.equal(dashboard.dashboard.panels.length,12);
console.log("Observability passed: three-service checkout trace, safe telemetry, real metrics, provisioned dashboard and five alert rules.");
