import assert from "node:assert/strict";
import test from "node:test";
import { randomUUID } from "node:crypto";
import { fork } from "node:child_process";
import { once } from "node:events";
import { Pool } from "pg";
import { getPool, query } from "@atelier/persistence";
import { signActor } from "@atelier/config/principal";
import { shutdownTelemetry } from "@atelier/config/instrumentation";
import { createServiceServer } from "@atelier/config/http";

test("real checkout boundaries: caller authorization, idempotency, webhook retry, dependency compensation and expired inventory", async t => {
  process.env.DATABASE_URL = process.env.COMMERCE_TEST_DATABASE_URL;
  assert.equal(new URL(process.env.DATABASE_URL).pathname, "/atelier_test");
  assert.equal(new URL(process.env.TEST_ADMIN_DATABASE_URL).pathname, "/atelier_test");
  const admin = new Pool({connectionString: process.env.TEST_ADMIN_DATABASE_URL});
  const artistProcess = fork(new URL("../../artist-artwork-service/src/server.ts", import.meta.url), {env: {...process.env, DATABASE_URL: process.env.ARTWORK_TEST_DATABASE_URL, ARTIST_ARTWORK_PORT: "4203", EVENT_BROKER_URL: "", OTEL_SERVICE_NAME: "artist-artwork", OTEL_METRICS_PORT: "9465"}, execArgv: ["--experimental-strip-types", "--import", "@atelier/config/instrumentation"], stdio: "inherit"});
  process.env.ARTIST_ARTWORK_SERVICE_URL = "http://127.0.0.1:4203";
  // Registered before anything below can throw: a failed setup used to leave the forked service listening, and node --test then never exited.
  let server, gatewayProcess;
  t.after(async () => { await shutdownTelemetry(); if(gatewayProcess){gatewayProcess.kill(); await once(gatewayProcess,"exit");} if(server) await new Promise(resolve=>server.close(resolve)); if(artistProcess.exitCode===null&&artistProcess.signalCode===null){const exited=once(artistProcess,"exit"); artistProcess.kill(); await exited;} await admin.end(); await getPool().end(); });
  let failStripe = false, stripeCreates = 0, failRefund = false;
  const sessions = new Map();
  t.mock.module(new URL("../src/infrastructure/stripe-client.ts", import.meta.url).href, {exports: {
    createCheckoutSession: async input => { if (failStripe) throw new Error("Injected Stripe outage"); stripeCreates++; if(process.env.ATELIER_TEST_TELEMETRY === "true") await new Promise(r=>setTimeout(r,150)); const id = `cs_${randomUUID()}`; const session = {id, url:`https://checkout.example.invalid/${id}`, payment_status:"paid", metadata: {buyerId: input.buyerId}}; sessions.set(id, session); return session; },
    retrieveCheckoutSession: async id => sessions.get(id),
    closeCheckoutSession: async () => "unknown", retrievePaymentIntent: async () => { if (failRefund) throw new Error("Injected Stripe lookup failure"); return {metadata: {orderIds: JSON.stringify(refundOrders)}}; },
  }});
  let shippoCalls = 0, shippoUnavailable = false;
  t.mock.module(new URL("../src/infrastructure/shippo-client.ts", import.meta.url).href, {exports: {getShippingRates: async () => {shippoCalls++; return shippoUnavailable ? [] : [{objectId:"fixture", provider:"fixture", serviceLevel:"fixture", amount:5, currency:"USD"}];}, purchaseLabel: async () => null, getTrackingStatus: async () => null, isShippoTestMode: () => false}});
  const {routes} = await import("../src/server.ts");
  server = createServiceServer({name:"commerce-integration", version:"test", health:()=>({status:"ok"}), routes, internalToken:process.env.ATELIER_INTERNAL_SERVICE_TOKEN});
  server.listen(0, "127.0.0.1"); await once(server,"listening");
  if (process.env.ATELIER_TEST_TELEMETRY === "true") {
    gatewayProcess = fork(new URL("./gateway-telemetry-worker.mjs", import.meta.url), {env:{...process.env,COMMERCE_SERVICE_URL:`http://127.0.0.1:${server.address().port}`,OTEL_SERVICE_NAME:"web-gateway",OTEL_METRICS_PORT:"9466"},execArgv:["--experimental-strip-types","--import","@atelier/config/instrumentation"],stdio:"inherit"});
    for(let i=0;i<100;i++) { if(await fetch("http://127.0.0.1:4200/health").then(r=>r.ok).catch(()=>false)) break; await new Promise(r=>setTimeout(r,100)); if(i===99) throw new Error("Gateway harness not ready"); }
  }
  for(let i=0;i<100;i++) { if(await fetch("http://127.0.0.1:4203/ready").then(r=>r.ok).catch(()=>false)) break; await new Promise(r=>setTimeout(r,100)); if(i===99) throw new Error("Artist service not ready"); }
  const call = (path, body, actor, key, token=true) => fetch(`http://127.0.0.1:${server.address().port}/v1/commerce${path}`, {method:"POST", headers:{"content-type":"application/json", ...(process.env.ATELIER_TEST_TELEMETRY === "true"?{"traceparent":"00-44444444444444444444444444444444-5555555555555555-01"}:{}), ...(token?{"x-service-token":process.env.ATELIER_INTERNAL_SERVICE_TOKEN}:{}), ...(actor?{"x-actor":signActor(actor)}:{}), ...(key?{"idempotency-key":key}:{})}, body:JSON.stringify(body)});
  const buyer = {id:randomUUID(),role:"buyer"}, other = {id:randomUUID(),role:"buyer"}, artist = {id:randomUUID(),role:"artist"};
  const shippingAddress = {fullName:"Fixture", address:"1 Test", city:"Test", postalCode:"12345", country:"US", phone:"0901234567"};
  const body = {buyerId:buyer.id, shippingAddress, method:"card"};
  assert.equal((await call("/checkout",body,null,null,false)).status,401);
  assert.equal((await call("/checkout",body)).status,401);
  assert.equal((await call("/checkout",body,artist)).status,403);
  assert.equal((await call("/checkout",body,other)).status,403);
  const artistId = randomUUID();
  await admin.query("insert into artist_artwork.artist_profiles(id,user_id,display_name,origin_postal_code,origin_country) values($1,$2,'Fixture','12345','US')",[artistId,artist.id]);
  const fixture = async () => { const id=randomUUID(); await admin.query("insert into artist_artwork.artworks(id,artist_id,title,price,width_cm,height_cm,edition_type,orientation,verification_status) values($1,$2,'Fixture',10,20,30,'original','portrait','verified')",[id,artistId]); assert.equal((await call('/cart',{buyerId:buyer.id,artworkId:id},buyer)).status,201); return id; };
  const artworkId = await fixture(), key=randomUUID();
  const editArtwork = actor => fetch(`http://127.0.0.1:4203/v1/artist-artwork/artworks/${artworkId}`, {method:"PATCH", headers:{"content-type":"application/json","x-service-token":process.env.ATELIER_INTERNAL_SERVICE_TOKEN,...(actor?{"x-actor":signActor(actor)}:{})},body:JSON.stringify({title:"Owner edit"})});
  assert.equal((await editArtwork()).status,401);
  assert.equal((await editArtwork(buyer)).status,403);
  assert.equal((await editArtwork({...artist,artistId:randomUUID()})).status,403);
  assert.equal((await editArtwork({...artist,artistId})).status,200);
  // Editing correctly returns the artwork to review; purchase uses a verified fixture.
  await admin.query("update artist_artwork.artworks set verification_status='verified' where id=$1",[artworkId]);
  if (gatewayProcess) {
    await query("insert into commerce.event_outbox(event_type,aggregate_id,correlation_id,payload,attempts) values('TelemetryFixture',$1,$2,'{}',10)",[randomUUID(),randomUUID()]);
    const {runOutboxPublisher}=await import("@atelier/events");
    const publisher=runOutboxPublisher({schema:"commerce",brokerUrl:"amqp://127.0.0.1:1",exchange:"telemetry-fixture",producer:"commerce"});
    publisher.stop();
    const response = await fetch("http://127.0.0.1:4200/api/checkout", {method:"POST",headers:{"content-type":"application/json","x-service-token":process.env.ATELIER_INTERNAL_SERVICE_TOKEN,"x-actor":signActor(buyer),"idempotency-key":key,"traceparent":"00-11111111111111111111111111111111-2222222222222222-01","x-correlation-id":"33333333-3333-4333-8333-333333333333"},body:JSON.stringify(body)});
    assert.equal(response.status,201);
  }
  const responses = await Promise.all(Array.from({length:12},()=>call("/checkout",body,buyer,key)));
  assert.ok(responses.every(r=>r.status===200||r.status===201));
  const results = await Promise.all(responses.map(r=>r.json()));
  assert.equal(new Set(results.map(r=>r.orders[0].id)).size,1);
  assert.ok(results.every(r=>r.checkoutUrl)); assert.equal(stripeCreates,1); assert.equal(shippoCalls,1);
  assert.equal((await call("/checkout",{...body,shippingAddress:{...shippingAddress,city:"Different"}},buyer,key)).status,409);
  const sessionId = [...sessions.keys()][0];
  assert.equal((await call("/checkout/confirm",{sessionId},other)).status,403);
  const webhook = {id:`evt_${randomUUID()}`,type:"checkout.session.completed",data:{object:{id:sessionId,payment_status:"paid"}}};
  const premature = {...webhook,id:`evt_${randomUUID()}`,data:{object:{id:"cs_not_persisted",payment_status:"paid"}}};
  assert.equal((await call("/payments/webhook",premature)).status,500);
  assert.equal((await query("select count(*)::int n from commerce.payment_events where provider_event_id=$1",[premature.id]))[0].n,0);
  const confirms = await Promise.all([call("/payments/webhook",webhook),call("/payments/webhook",webhook),call("/checkout/confirm",{sessionId},buyer)]);
  assert.ok(confirms.every(r=>r.status===200));
  assert.equal((await query("select count(*)::int n from commerce.event_outbox where event_type='PaymentSucceeded' and aggregate_id=$1",[results[0].orders[0].id]))[0].n,1);
  assert.equal((await admin.query("select availability from artist_artwork.artworks where id=$1",[artworkId])).rows[0].availability,"sold");
  const orderPath=`/orders/${results[0].orders[0].id}/ship`;
  assert.equal((await call(orderPath,{artistId},buyer)).status,403);
  const wrongArtistId=randomUUID();
  assert.equal((await call(orderPath,{artistId:wrongArtistId},{...artist,artistId:wrongArtistId})).status,403);
  assert.equal((await call(orderPath,{artistId},{...artist,artistId})).status,200);
  const refundOrders=results[0].orders.map(o=>o.id);
  const refund={id:`evt_${randomUUID()}`,type:"charge.refunded",data:{object:{payment_intent:"pi_fixture"}}};
  failRefund=true; assert.equal((await call("/payments/webhook",refund)).status,500);
  assert.equal((await query("select count(*)::int n from commerce.payment_events where provider_event_id=$1",[refund.id]))[0].n,0);
  failRefund=false; assert.equal((await call("/payments/webhook",refund)).status,200);
  assert.equal((await query("select status from commerce.payments where order_id=$1",[refundOrders[0]]))[0].status,"refunded");
  const transientArtwork = await fixture();
  shippoUnavailable=true;
  const transientCheckout=await call("/checkout",body,buyer,randomUUID()); assert.equal(transientCheckout.status,201);
  const transientBody=await transientCheckout.json(), transientSession=[...sessions.keys()].at(-1);
  assert.equal(transientBody.orders[0].totalAmount,21); // Existing same-region shipping fallback: 10 + 8 + 3.
  shippoUnavailable=false;
  const artistUrl=process.env.ARTIST_ARTWORK_SERVICE_URL;
  process.env.ARTIST_ARTWORK_SERVICE_URL="http://127.0.0.1:1";
  assert.equal((await call("/checkout/confirm",{sessionId:transientSession},buyer)).status,200);
  assert.equal((await query("select inventory_synced_at from commerce.checkout_sessions where stripe_session_id=$1",[transientSession]))[0].inventory_synced_at,null);
  process.env.ARTIST_ARTWORK_SERVICE_URL=artistUrl;
  assert.equal((await call("/checkout/confirm",{sessionId:transientSession},buyer)).status,200);
  assert.ok((await query("select inventory_synced_at from commerce.checkout_sessions where stripe_session_id=$1",[transientSession]))[0].inventory_synced_at);
  assert.equal((await admin.query("select availability from artist_artwork.artworks where id=$1",[transientArtwork])).rows[0].availability,"sold");
  assert.equal((await query("select count(*)::int n from commerce.event_outbox where event_type='PaymentSucceeded' and aggregate_id=$1",[transientBody.orders[0].id]))[0].n,1);
  const failedArtwork = await fixture(); failStripe=true;
  assert.equal((await call("/checkout",body,buyer,randomUUID())).status,500);
  assert.equal((await query("select count(*)::int n from commerce.orders where artwork_id=$1",[failedArtwork]))[0].n,0);
  assert.equal((await query("select count(*)::int n from commerce.cart_items where buyer_id=$1 and artwork_id=$2",[buyer.id,failedArtwork]))[0].n,1);
  assert.equal((await admin.query("select availability from artist_artwork.artworks where id=$1",[failedArtwork])).rows[0].availability,"available");
  failStripe=false;
  const recovered=await call("/checkout",body,buyer,randomUUID()); assert.equal(recovered.status,201);
  const recoveredBody=await recovered.json(), expiredSession=[...sessions.keys()].at(-1);
  await admin.query("update artist_artwork.inventory_reservations set expires_at=now()-interval '1 second' where artwork_id=$1 and status='pending'",[failedArtwork]);
  assert.equal((await call("/checkout/confirm",{sessionId:expiredSession},buyer)).status,200);
  assert.equal((await admin.query("select availability from artist_artwork.artworks where id=$1",[failedArtwork])).rows[0].availability,"reserved");
  assert.equal((await query("select status from commerce.orders where id=$1",[recoveredBody.orders[0].id]))[0].status,"paid");
  const reconciliation = (await query("select inventory_synced_at, inventory_error from commerce.checkout_sessions where stripe_session_id=$1",[expiredSession]))[0];
  assert.equal(reconciliation.inventory_synced_at,null);
  assert.equal(reconciliation.inventory_error,"Inventory requires reconciliation");
  assert.equal((await call(`/orders/${recoveredBody.orders[0].id}/ship`,{artistId},{...artist,artistId})).status,403);
  if (gatewayProcess) {
    // Allow periodic exporters and Prometheus to observe running workers before teardown.
    await new Promise(r => setTimeout(r,3000));
    const metrics = await fetch("http://127.0.0.1:9464/metrics").then(r=>r.text());
    assert.match(metrics,/atelier_http_requests_total/);
    assert.match(metrics,/atelier_db_pool_connections/);
    assert.match(metrics,/atelier_outbox_pending/);
    assert.match(metrics,/atelier_outbox_exhausted[^\n]* [1-9]\d*/);
    assert.ok(!metrics.includes(buyer.id));
  }
  await t.test("a curated Fitz artwork uses normal cart, checkout and inventory without a historical login or shipping origin", async () => {
    const demoBuyer = { id: randomUUID(), role: "buyer" };
    const importBody = {
      sourceKey: `fitzwilliam:checkout-${randomUUID()}`, title: "Au Café", medium: "Oil on canvas",
      imageUrl: "/img/met-import/fitz-2387.jpg", widthCm: 54.6, heightCm: 65.7, year: 1876,
      price: 1500, currency: "USD", description: "Circa 1875–1877. Fitzwilliam Museum, accession 2387.",
      artist: { sourceKey: `fitzwilliam:agent-${Date.now()}`, displayName: "Edgar Degas", bio: "French painter and sculptor, 1834–1917." },
    };
    const importWork = () => fetch("http://127.0.0.1:4203/v1/artist-artwork/imports/fitz", {
      method: "POST", headers: { "content-type": "application/json", "x-service-token": process.env.ATELIER_INTERNAL_SERVICE_TOKEN }, body: JSON.stringify(importBody),
    });
    const importedResponse = await importWork();
    assert.equal(importedResponse.status, 200);
    const { artwork: imported } = await importedResponse.json();
    const profile = await fetch(`http://127.0.0.1:4203/v1/artist-artwork/artists/${imported.artistId}`, { headers: { "x-service-token": process.env.ATELIER_INTERNAL_SERVICE_TOKEN } }).then(r => r.json());
    assert.equal(profile.userId, undefined);
    assert.equal((await call("/cart", { buyerId: demoBuyer.id, artworkId: imported.id }, demoBuyer)).status, 201);
    const checkoutKey = randomUUID(), shippoCallsBefore = shippoCalls;
    const demoBody = { ...body, buyerId: demoBuyer.id };
    const checkout = await call("/checkout", demoBody, demoBuyer, checkoutKey);
    assert.equal(checkout.status, 201);
    const checkoutBody = await checkout.json();
    assert.equal(checkoutBody.orders[0].totalAmount, 1500);
    assert.equal(shippoCalls, shippoCallsBefore);
    const demoSessionId = [...sessions.keys()].at(-1);
    const retry = await call("/checkout", demoBody, demoBuyer, checkoutKey);
    assert.equal(retry.status, 200);
    assert.deepEqual((await retry.json()).orders.map(o => o.id), checkoutBody.orders.map(o => o.id));
    assert.equal((await call("/checkout/confirm", { sessionId: demoSessionId }, demoBuyer)).status, 200);
    const reimported = await importWork();
    assert.equal(reimported.status, 200);
    assert.equal((await reimported.json()).artwork.availability, "sold");
  });
  await t.test("cancelling an open payment puts its artworks back in the cart, once; a paid or expired one does not", async () => {
    process.env.SEPAY_ACCOUNT_NUMBER = "0000000000";
    process.env.SEPAY_BANK = "Fixture";
    const canceller = { id: randomUUID(), role: "buyer" };
    const artwork = await fixture();
    // fixture() fills the main buyer's cart; this scenario needs its own.
    await query("delete from commerce.cart_items where buyer_id=$1 and artwork_id=$2", [buyer.id, artwork]);
    const cartRows = async () => (await query("select count(*)::int n from commerce.cart_items where buyer_id=$1 and artwork_id=$2", [canceller.id, artwork]))[0].n;
    const addToCart = async () => assert.equal((await call("/cart", { buyerId: canceller.id, artworkId: artwork }, canceller)).status, 201);
    const checkoutBank = async () => {
      const response = await call("/checkout", { ...body, buyerId: canceller.id, method: "bank_transfer" }, canceller, randomUUID());
      assert.equal(response.status, 201);
      return new URL((await response.json()).checkoutUrl).searchParams.get("session_id");
    };
    const cancel = async (id) => (await (await call("/checkout/cancel", { sessionId: id, buyerId: canceller.id }, canceller)).json()).cancelled;

    await addToCart();
    const first = await checkoutBank();
    assert.equal(await cartRows(), 0);
    assert.equal(await cancel(first), true);
    assert.equal(await cartRows(), 1);
    assert.equal(await cancel(first), false);
    assert.equal(await cartRows(), 1);
    await query("delete from commerce.cart_items where buyer_id=$1", [canceller.id]);
    assert.equal(await cancel(first), false); // already expired
    assert.equal(await cartRows(), 0);

    // Added again while the order was pending: still one row after cancelling.
    await addToCart();
    const second = await checkoutBank();
    await addToCart();
    assert.equal(await cancel(second), true);
    assert.equal(await cartRows(), 1);

    const third = await checkoutBank();
    await query("update commerce.checkout_sessions set status='completed' where stripe_session_id=$1", [third]);
    assert.equal(await cancel(third), false);
    assert.equal(await cartRows(), 0);
  });
  // External inventory failure remains an explicit reconciliation alert; no exactly-once claim.
});
