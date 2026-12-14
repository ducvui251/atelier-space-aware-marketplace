import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import test from "node:test";
import { handleMomoIpn, handleSepayWebhook } from "../src/application/payment-webhooks.ts";

const secretKey = "sk", accessKey = "ak";
const ipnBase = { amount: 250000, extraData: "", message: "ok", orderId: "momo_o1", orderInfo: "A", orderType: "momo_wallet", partnerCode: "MOMO", payType: "qr", requestId: "momo_o1", responseTime: 1, resultCode: 0, transId: 7 };
const signedIpn = (over = {}) => {
  const b = { ...ipnBase, ...over };
  const raw = ["amount", "extraData", "message", "orderId", "orderInfo", "orderType", "partnerCode", "payType", "requestId", "responseTime", "resultCode", "transId"].reduce((s, k) => `${s}&${k}=${b[k]}`, `accessKey=${accessKey}`);
  return { ...b, signature: createHmac("sha256", secretKey).update(raw).digest("hex") };
};

function fixture(overrides = {}) {
  const calls = { confirm: [], fail: [], release: [], sync: [], logs: [] };
  const seen = new Set();
  return {
    calls,
    deps: {
      tx: (fn) => fn(undefined),
      recordEvent: async (id) => { if (seen.has(id)) return false; seen.add(id); return true; },
      getSession: async () => ({ status: "open", orderIds: ["o1"], amountVnd: null }),
      totalVnd: async () => 250000,
      confirm: async (k) => { calls.confirm.push(k); return true; },
      fail: async (ids) => { calls.fail.push(ids); return { reservationIds: ["r1"] }; },
      release: async (ids) => { calls.release.push(ids); },
      syncInventory: async (k) => { calls.sync.push(k); },
      log: (l, m) => calls.logs.push([l, m]),
      ...overrides,
    },
  };
}
const momoCfg = { secretKey, accessKey };

test("MoMo IPN with a bad signature is rejected and confirms nothing", async () => {
  const { deps, calls } = fixture();
  assert.equal((await handleMomoIpn({ ...signedIpn(), amount: 1 }, deps, momoCfg)).status, 400);
  assert.deepEqual(calls.confirm, []);
});

test("MoMo IPN confirms once; a redelivery is a duplicate", async () => {
  const { deps, calls } = fixture();
  assert.equal((await handleMomoIpn(signedIpn(), deps, momoCfg)).body.outcome, "confirmed");
  assert.equal((await handleMomoIpn(signedIpn(), deps, momoCfg)).body.outcome, "duplicate");
  assert.deepEqual(calls.confirm, ["momo_o1"]);
  assert.deepEqual(calls.sync, ["momo_o1"]);
});

test("MoMo IPN with a different amount does not confirm", async () => {
  const { deps, calls } = fixture({ totalVnd: async () => 260000 });
  assert.equal((await handleMomoIpn(signedIpn(), deps, momoCfg)).body.outcome, "amount_mismatch");
  assert.deepEqual(calls.confirm, []);
});

test("MoMo IPN with resultCode != 0 cancels the order and releases the reservation", async () => {
  const { deps, calls } = fixture();
  assert.equal((await handleMomoIpn(signedIpn({ resultCode: 1005 }), deps, momoCfg)).body.outcome, "failed");
  assert.deepEqual(calls.fail, [["o1"]]);
  assert.deepEqual(calls.release, [["r1"]]);
  assert.deepEqual(calls.confirm, []);
});

test("MoMo IPN before the session exists throws so MoMo retries", async () => {
  const { deps } = fixture({ getSession: async () => null });
  await assert.rejects(handleMomoIpn(signedIpn(), deps, momoCfg), /not yet persisted/);
});

const sepayCfg = { apiKey: "k" };
const transfer = { id: 11, transferType: "in", transferAmount: 250000, content: "atl12ab34cd thanh toan" };

test("SePay webhook with a wrong key is 401", async () => {
  const { deps } = fixture();
  assert.equal((await handleSepayWebhook({ authorization: "Apikey x", payload: transfer }, deps, sepayCfg)).status, 401);
});

test("SePay transfer covering the total confirms the order; overpay too", async () => {
  const { deps, calls } = fixture();
  assert.equal((await handleSepayWebhook({ authorization: "Apikey k", payload: transfer }, deps, sepayCfg)).body.matched, true);
  assert.deepEqual(calls.confirm, ["bank_ATL12AB34CD"]);
  const second = fixture();
  assert.equal((await handleSepayWebhook({ authorization: "Apikey k", payload: { ...transfer, id: 12, transferAmount: 300000 } }, second.deps, sepayCfg)).body.matched, true);
});

test("SePay transfer short by one dong does not confirm but still answers 200", async () => {
  const { deps, calls } = fixture();
  const result = await handleSepayWebhook({ authorization: "Apikey k", payload: { ...transfer, transferAmount: 249999 } }, deps, sepayCfg);
  assert.equal(result.status, 200);
  assert.equal(result.body.matched, false);
  assert.deepEqual(calls.confirm, []);
});

test("SePay redelivery of the same transaction id confirms once; no code in content is unmatched", async () => {
  const { deps, calls } = fixture();
  await handleSepayWebhook({ authorization: "Apikey k", payload: transfer }, deps, sepayCfg);
  assert.equal((await handleSepayWebhook({ authorization: "Apikey k", payload: transfer }, deps, sepayCfg)).body.matched, false);
  assert.equal(calls.confirm.length, 1);
  assert.equal((await handleSepayWebhook({ authorization: "Apikey k", payload: { ...transfer, id: 99, content: "hello" } }, deps, sepayCfg)).body.matched, false);
});

test("MoMo payment after the session expired is kept as evidence, never reopening the order", async () => {
  const { deps, calls } = fixture({ getSession: async () => ({ status: "expired", orderIds: ["o1"], amountVnd: 250000 }) });
  assert.equal((await handleMomoIpn(signedIpn(), deps, momoCfg)).body.outcome, "late_payment");
  assert.deepEqual(calls.confirm, []);
  assert.ok(calls.logs.some(([level, message]) => level === "error" && /manual refund/.test(message)));
});

test("SePay transfer after the session expired is not matched and is logged for a manual refund", async () => {
  const { deps, calls } = fixture({ getSession: async () => ({ status: "expired", orderIds: ["o1"], amountVnd: 250000 }) });
  assert.equal((await handleSepayWebhook({ authorization: "Apikey k", payload: transfer }, deps, sepayCfg)).body.matched, false);
  assert.deepEqual(calls.confirm, []);
  assert.ok(calls.logs.some(([level, message]) => level === "error" && /manual refund/.test(message)));
});

test("the stored session amount is used, so a changed exchange rate cannot reject a correct payment", async () => {
  const { deps, calls } = fixture({ getSession: async () => ({ status: "open", orderIds: ["o1"], amountVnd: 250000 }), totalVnd: async () => 999999 });
  assert.equal((await handleMomoIpn(signedIpn(), deps, momoCfg)).body.outcome, "confirmed");
  const second = fixture({ getSession: async () => ({ status: "open", orderIds: ["o1"], amountVnd: 250000 }), totalVnd: async () => 999999 });
  assert.equal((await handleSepayWebhook({ authorization: "Apikey k", payload: transfer }, second.deps, sepayCfg)).body.matched, true);
  assert.deepEqual(calls.confirm, ["momo_o1"]);
});
