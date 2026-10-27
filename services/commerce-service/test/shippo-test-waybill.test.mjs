import assert from "node:assert/strict";
import test from "node:test";
import { isShippoTestMode } from "../src/infrastructure/shippo-client.ts";
import { resolveWaybill, shippoTestWaybill } from "../src/domain/waybill.ts";

const artwork = { widthCm: 40, heightCm: 30 };
const origin = { name: "Maria", postalCode: "94103", country: "US", phone: null, email: null, state: "CA" };
const destination = { name: "Buyer", street1: "1 Main St", city: "Hue", postalCode: "10000", country: "VN", phone: "0123" };

test("a Shippo test token is recognised, a live or missing token is not", () => {
  const saved = process.env.SHIPPO_API_TOKEN;
  try {
    process.env.SHIPPO_API_TOKEN = "shippo_test_abc123";
    assert.equal(isShippoTestMode(), true);
    process.env.SHIPPO_API_TOKEN = "shippo_live_abc123";
    assert.equal(isShippoTestMode(), false);
    delete process.env.SHIPPO_API_TOKEN;
    assert.equal(isShippoTestMode(), false);
  } finally {
    if (saved === undefined) delete process.env.SHIPPO_API_TOKEN; else process.env.SHIPPO_API_TOKEN = saved;
  }
});

test("the test waybill uses Shippo's own test carrier and tracking number, so the tracking lookup works", () => {
  assert.deepEqual(shippoTestWaybill(), { carrier: "shippo", trackingNumber: "SHIPPO_TRANSIT" });
});

test("with a test token shipping makes no carrier call and returns the test waybill", async (t) => {
  const saved = process.env.SHIPPO_API_TOKEN;
  process.env.SHIPPO_API_TOKEN = "shippo_test_abc123";
  const fetch = t.mock.method(globalThis, "fetch", async () => { throw new Error("no network call expected"); });
  try {
    assert.deepEqual(await resolveWaybill("order-1", artwork, origin, destination), { carrier: "shippo", trackingNumber: "SHIPPO_TRANSIT" });
    assert.equal(fetch.mock.callCount(), 0);
  } finally {
    if (saved === undefined) delete process.env.SHIPPO_API_TOKEN; else process.env.SHIPPO_API_TOKEN = saved;
  }
});

test("without any token the simulated waybill is still used", async () => {
  const saved = process.env.SHIPPO_API_TOKEN;
  delete process.env.SHIPPO_API_TOKEN;
  try {
    const waybill = await resolveWaybill("11111111-1111-4111-8111-111111111111", artwork, { ...origin, postalCode: null, country: null }, destination);
    assert.ok(["GHN Express", "GHTK", "Viettel Post"].includes(waybill.carrier));
  } finally {
    if (saved !== undefined) process.env.SHIPPO_API_TOKEN = saved;
  }
});
