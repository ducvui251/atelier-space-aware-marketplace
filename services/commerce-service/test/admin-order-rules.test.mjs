import assert from "node:assert/strict";
import test from "node:test";
import { checkAdminOrderAction } from "../src/domain/admin-order-rules.ts";

const WINDOW = 35;
const facts = (extra = {}) => ({ status: "cancelled", paid: false, ageMinutes: 600, openCheckout: false, ...extra });

test("a cancelled unpaid order can be deleted; cancelling it again is harmless", () => {
  assert.equal(checkAdminOrderAction(facts(), "delete", WINDOW), null);
  assert.equal(checkAdminOrderAction(facts(), "cancel", WINDOW), null);
});

test("an unpaid order whose payment window is over can be cancelled or deleted", () => {
  for (const status of ["pending", "confirmed"]) {
    assert.equal(checkAdminOrderAction(facts({ status, ageMinutes: 36 }), "cancel", WINDOW), null);
    assert.equal(checkAdminOrderAction(facts({ status, ageMinutes: 36 }), "delete", WINDOW), null);
  }
});

test("an order still inside the payment window is refused (Stripe could still take the money)", () => {
  for (const action of ["cancel", "delete"]) {
    const refusal = checkAdminOrderAction(facts({ status: "pending", ageMinutes: 5 }), action, WINDOW);
    assert.equal(refusal?.code, "STILL_PAYABLE");
  }
});

test("a paid or refunded order is never cancelled or deleted, whatever its status says", () => {
  for (const status of ["pending", "confirmed", "paid", "cancelled"]) {
    for (const action of ["cancel", "delete"]) assert.equal(checkAdminOrderAction(facts({ status, paid: true }), action, WINDOW)?.code, "PAID");
  }
});

test("paid, shipped and completed orders are not removable even if no payment row is found", () => {
  for (const status of ["paid", "shipped", "completed"]) {
    assert.ok(checkAdminOrderAction(facts({ status }), "delete", WINDOW));
    assert.ok(checkAdminOrderAction(facts({ status }), "cancel", WINDOW));
  }
});

test("the shipping address can be corrected until the order ships", () => {
  for (const status of ["pending", "confirmed", "paid"]) assert.equal(checkAdminOrderAction(facts({ status, paid: status === "paid" }), "edit-address", WINDOW), null);
  for (const status of ["shipped", "completed", "cancelled"]) assert.equal(checkAdminOrderAction(facts({ status }), "edit-address", WINDOW)?.code, "NOT_ALLOWED");
});

test("an order held by a checkout session that is still open is refused even after the window (Stripe may have charged it)", () => {
  for (const action of ["cancel", "delete"]) {
    for (const status of ["pending", "confirmed"]) {
      assert.equal(checkAdminOrderAction(facts({ status, ageMinutes: 600, openCheckout: true }), action, WINDOW)?.code, "PAYMENT_PENDING");
    }
  }
  // fixing the address is harmless either way
  assert.equal(checkAdminOrderAction(facts({ status: "pending", openCheckout: true }), "edit-address", WINDOW), null);
});

test("the payment window boundary: still payable just before 35 minutes, free from exactly 35", () => {
  assert.equal(checkAdminOrderAction(facts({ status: "pending", ageMinutes: 34.99 }), "cancel", WINDOW)?.code, "STILL_PAYABLE");
  assert.equal(checkAdminOrderAction(facts({ status: "pending", ageMinutes: 35 }), "cancel", WINDOW), null);
});

test("a missing or broken age fails closed: the order is treated as still payable", () => {
  for (const ageMinutes of [Number.NaN, undefined]) {
    assert.equal(checkAdminOrderAction(facts({ status: "pending", ageMinutes }), "delete", WINDOW)?.code, "STILL_PAYABLE");
  }
});
