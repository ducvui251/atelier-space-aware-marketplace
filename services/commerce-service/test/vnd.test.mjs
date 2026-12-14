import assert from "node:assert/strict";
import test from "node:test";
import { isStripeSession, newBankCode, toVnd } from "../src/domain/vnd.ts";

test("toVnd converts USD at the given rate", () => {
  assert.equal(toVnd(10, "USD", 25000), 250000);
  assert.equal(toVnd(10.01, "USD", 25000), 250250);
});

test("toVnd rounds up so the buyer never underpays", () => {
  assert.equal(toVnd(0.00001, "USD", 25000), 1);
});

test("toVnd passes VND through and rejects other currencies", () => {
  assert.equal(toVnd(1000.2, "VND"), 1001);
  assert.throws(() => toVnd(5, "EUR"), /Unsupported currency/);
});

test("newBankCode is ATL plus 8 hex digits and unique", () => {
  const a = newBankCode();
  assert.match(a, /^ATL[0-9A-F]{8}$/);
  assert.notEqual(a, newBankCode());
});

test("isStripeSession only recognises Stripe ids", () => {
  assert.equal(isStripeSession("cs_test_1"), true);
  assert.equal(isStripeSession("momo_x"), false);
});
