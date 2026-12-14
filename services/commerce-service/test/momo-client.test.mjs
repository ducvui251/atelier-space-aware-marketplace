import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import test from "node:test";
import { MomoUnavailableError, createMomoPayment, momoIpnUrl, signMomo, verifyMomoIpn } from "../src/infrastructure/momo-client.ts";

const secret = "secret-key";
const accessKey = "access-key";
const ipn = { amount: 250000, extraData: "", message: "Successful.", orderId: "momo_o1", orderInfo: "Atelier", orderType: "momo_wallet", partnerCode: "MOMO", payType: "qr", requestId: "momo_o1", responseTime: 1700000000000, resultCode: 0, transId: 99 };
const rawIpn = (b) => `accessKey=${accessKey}&amount=${b.amount}&extraData=${b.extraData}&message=${b.message}&orderId=${b.orderId}&orderInfo=${b.orderInfo}&orderType=${b.orderType}&partnerCode=${b.partnerCode}&payType=${b.payType}&requestId=${b.requestId}&responseTime=${b.responseTime}&resultCode=${b.resultCode}&transId=${b.transId}`;
const signed = (b) => ({ ...b, signature: createHmac("sha256", secret).update(rawIpn(b)).digest("hex") });

test("signMomo is HMAC-SHA256 of key=value pairs in the given order", () => {
  const expected = createHmac("sha256", secret).update("a=1&b=2").digest("hex");
  assert.equal(signMomo({ b: 2, a: 1 }, ["a", "b"], secret), expected);
});

test("verifyMomoIpn accepts a correct signature", () => assert.equal(verifyMomoIpn(signed(ipn), secret, accessKey), true));
test("verifyMomoIpn rejects a changed amount", () => assert.equal(verifyMomoIpn({ ...signed(ipn), amount: 250001 }, secret, accessKey), false));
test("verifyMomoIpn rejects a missing signature", () => assert.equal(verifyMomoIpn(ipn, secret, accessKey), false));

test("createMomoPayment returns payUrl and sends a 64-char signature", async () => {
  Object.assign(process.env, { MOMO_PARTNER_CODE: "MOMO", MOMO_ACCESS_KEY: accessKey, MOMO_SECRET_KEY: secret });
  const realFetch = globalThis.fetch;
  let sent;
  globalThis.fetch = async (_url, init) => { sent = JSON.parse(init.body); return { json: async () => ({ resultCode: 0, payUrl: "https://x" }) }; };
  try {
    assert.deepEqual(await createMomoPayment({ orderId: "momo_o1", amountVnd: 250000, orderInfo: "Atelier", redirectUrl: "https://r", ipnUrl: "https://i" }), { payUrl: "https://x" });
    assert.match(sent.signature, /^[0-9a-f]{64}$/);
    assert.equal(sent.requestType, "payWithMethod");
    assert.equal(sent.accessKey, undefined);
    assert.equal(sent.orderExpireTime, undefined);
    await createMomoPayment({ orderId: "momo_o2", amountVnd: 1000, orderInfo: "x", redirectUrl: "r", ipnUrl: "i", expireMinutes: 13 });
    assert.equal(sent.orderExpireTime, 13);
    globalThis.fetch = async () => ({ json: async () => ({ resultCode: 1006, message: "denied" }) });
    await assert.rejects(createMomoPayment({ orderId: "o", amountVnd: 1, orderInfo: "x", redirectUrl: "r", ipnUrl: "i" }), /1006/);
  } finally { globalThis.fetch = realFetch; }
});

test("momoIpnUrl uses the public base when set and the gateway URL otherwise", () => {
  assert.equal(momoIpnUrl("http://localhost:3000", "https://x.trycloudflare.com/"), "https://x.trycloudflare.com/api/webhooks/momo");
  assert.equal(momoIpnUrl("http://localhost:3000", undefined), "http://localhost:3000/api/webhooks/momo");
  assert.equal(momoIpnUrl("http://localhost:3000", ""), "http://localhost:3000/api/webhooks/momo");
});

test("createMomoPayment raises MomoUnavailableError when MoMo answers with HTML or cannot be reached", async () => {
  Object.assign(process.env, { MOMO_PARTNER_CODE: "MOMO", MOMO_ACCESS_KEY: "a", MOMO_SECRET_KEY: "s" });
  const realFetch = globalThis.fetch;
  const input = { orderId: "o", amountVnd: 1, orderInfo: "x", redirectUrl: "r", ipnUrl: "i" };
  try {
    globalThis.fetch = async () => ({ status: 403, json: async () => { throw new SyntaxError("Unexpected token <"); } });
    await assert.rejects(createMomoPayment(input), MomoUnavailableError);
    globalThis.fetch = async () => { throw new TypeError("fetch failed"); };
    await assert.rejects(createMomoPayment(input), MomoUnavailableError);
  } finally { globalThis.fetch = realFetch; }
});
