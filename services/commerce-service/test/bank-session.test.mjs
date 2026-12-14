import assert from "node:assert/strict";
import test from "node:test";
import { bankSessionView } from "../src/application/bank-session.ts";

const base = { key: "bank_ATL12AB34CD", status: "open", amountVnd: 250000, createdAt: new Date("2026-12-09T10:00:00Z"), windowMinutes: 13, account: "0123", bank: "TPBank" };

test("bankSessionView builds the QR from our config and the deadline from the creation time", () => {
  const view = bankSessionView(base);
  assert.equal(view.code, "ATL12AB34CD");
  assert.equal(view.bank, "TPBank");
  assert.equal(view.account, "0123");
  assert.equal(view.demoPayUrl, undefined);
  assert.equal(bankSessionView({ ...base, demoBaseUrl: "http://192.168.1.5:3000/" }).demoPayUrl, "http://192.168.1.5:3000/pay/demo?code=ATL12AB34CD");
  assert.equal(view.qrUrl, "https://qr.sepay.vn/img?acc=0123&bank=TPBank&amount=250000&des=ATL12AB34CD");
  assert.equal(view.expiresAt, "2026-12-09T10:13:00.000Z");
});

test("bankSessionView is null when bank transfer is not configured or the amount is unknown", () => {
  assert.equal(bankSessionView({ ...base, account: undefined }), null);
  assert.equal(bankSessionView({ ...base, amountVnd: null }), null);
});
