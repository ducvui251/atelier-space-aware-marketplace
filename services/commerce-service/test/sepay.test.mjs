import assert from "node:assert/strict";
import test from "node:test";
import { buildVietQrUrl, matchSepayTransfer, verifySepayAuth } from "../src/infrastructure/sepay.ts";

const expected = { code: "ATL12AB34CD", amountVnd: 250000 };
const tx = { id: 1, transferType: "in", transferAmount: 250000, content: "chuyen khoan atl12ab34cd" };

test("buildVietQrUrl carries account, bank, amount and code", () => {
  const url = buildVietQrUrl({ account: "0123", bank: "TPBank", amountVnd: 250000, code: "ATL12AB34CD" });
  assert.equal(url, "https://qr.sepay.vn/img?acc=0123&bank=TPBank&amount=250000&des=ATL12AB34CD");
});

test("verifySepayAuth checks the Apikey header", () => {
  assert.equal(verifySepayAuth("Apikey k", "k"), true);
  assert.equal(verifySepayAuth("Apikey x", "k"), false);
  assert.equal(verifySepayAuth(undefined, "k"), false);
});

test("matchSepayTransfer: exact, case-insensitive content, overpay match", () => {
  assert.equal(matchSepayTransfer(tx, expected), true);
  assert.equal(matchSepayTransfer({ ...tx, transferAmount: 300000 }, expected), true);
});

test("matchSepayTransfer: short by one dong, outgoing, or wrong code do not match", () => {
  assert.equal(matchSepayTransfer({ ...tx, transferAmount: 249999 }, expected), false);
  assert.equal(matchSepayTransfer({ ...tx, transferType: "out" }, expected), false);
  assert.equal(matchSepayTransfer({ ...tx, content: "ATLFFFFFFFF" }, expected), false);
});
