import assert from "node:assert/strict";
import test from "node:test";
import { AccountSyncRequestSchema } from "@atelier/contracts";
import { signPrincipal, verifyPrincipal } from "@atelier/config/principal";

test("sync cannot assign an admin role or accept invalid identity", () => {
  const user = { authUserId: "00000000-0000-4000-8000-000000000001", email: "buyer@example.org", role: "buyer" };
  assert.equal(AccountSyncRequestSchema.safeParse(user).success, true);
  assert.equal(AccountSyncRequestSchema.safeParse({ ...user, role: "admin" }).success, false);
  assert.equal(AccountSyncRequestSchema.safeParse({ ...user, authUserId: "forged" }).success, false);
});
test("a signed principal cannot be used for another account", (t) => {
  const previous = process.env.ATELIER_PRINCIPAL_SIGNING_SECRET;
  process.env.ATELIER_PRINCIPAL_SIGNING_SECRET = "unit-test-only";
  t.after(() => { if (previous === undefined) delete process.env.ATELIER_PRINCIPAL_SIGNING_SECRET; else process.env.ATELIER_PRINCIPAL_SIGNING_SECRET = previous; });
  const principal = signPrincipal("buyer");
  assert.equal(verifyPrincipal(principal), "buyer");
  assert.equal(verifyPrincipal(principal.replace("buyer", "admin")), null);
  assert.equal(verifyPrincipal(undefined), null);
});
