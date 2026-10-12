import assert from "node:assert/strict";
import test from "node:test";
import * as principals from "../src/principal.ts";

test("actor assertions preserve trusted role/ownership and reject malformed or forged claims", () => {
  process.env.ATELIER_PRINCIPAL_SIGNING_SECRET = "actor-test-secret";
  const actor = { id: "11111111-1111-4111-8111-111111111111", role: "buyer" };
  const token = principals.signActor(actor);
  assert.deepEqual(principals.verifyActor(token), actor);
  assert.equal(principals.verifyActor(`${token}x`), null);
  assert.equal(principals.verifyActor(principals.signPrincipal("not-an-actor")), null);
  assert.equal(principals.verifyActor(principals.signPrincipal(Buffer.from(JSON.stringify({...actor, role:"root"})).toString("base64url"))), null);
});
