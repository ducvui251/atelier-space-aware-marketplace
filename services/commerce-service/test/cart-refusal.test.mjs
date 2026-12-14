import assert from "node:assert/strict";
import test from "node:test";
import { cartRefusal } from "../src/domain/cart-rules.ts";

test("a sold, unverified or unknown artwork cannot go into a cart", () => {
  assert.equal(cartRefusal({ availability: "sold", verificationStatus: "verified" }), "This artwork is already sold");
  assert.ok(cartRefusal({ availability: "available", verificationStatus: "pending" }));
  assert.ok(cartRefusal(undefined));
});

test("an available or merely reserved verified artwork can", () => {
  assert.equal(cartRefusal({ availability: "available", verificationStatus: "verified" }), null);
  assert.equal(cartRefusal({ availability: "reserved", verificationStatus: "verified" }), null);
});
