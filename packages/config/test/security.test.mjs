import assert from "node:assert/strict";
import test from "node:test";
import { signPrincipal, verifyPrincipal } from "../src/principal.ts";
import { InternalServiceError, requestInternalService } from "../src/service-client.ts";

test("principal verification fails closed for expiry, wrong secret and malformed tokens", (t) => {
  const previous = process.env.ATELIER_PRINCIPAL_SIGNING_SECRET;
  process.env.ATELIER_PRINCIPAL_SIGNING_SECRET = "unit-secret";
  t.after(() => { if (previous === undefined) delete process.env.ATELIER_PRINCIPAL_SIGNING_SECRET; else process.env.ATELIER_PRINCIPAL_SIGNING_SECRET = previous; });
  const principal = signPrincipal("buyer");
  assert.equal(verifyPrincipal(principal), "buyer");
  for (const malformed of ["", "buyer", "a.b.c", `${principal}extra`]) assert.equal(verifyPrincipal(malformed), null);
  t.mock.method(Date, "now", () => Number(principal.split(".")[1]) + 1);
  assert.equal(verifyPrincipal(principal), null);
  t.mock.restoreAll();
  process.env.ATELIER_PRINCIPAL_SIGNING_SECRET = "different";
  assert.equal(verifyPrincipal(principal), null);
  delete process.env.ATELIER_PRINCIPAL_SIGNING_SECRET;
  assert.equal(verifyPrincipal(principal), null);
});
test("internal calls attach token/correlation, preserve errors and abort stalled dependencies", async (t) => {
  const previous = { url: process.env.COMMERCE_SERVICE_URL, token: process.env.ATELIER_INTERNAL_SERVICE_TOKEN };
  process.env.COMMERCE_SERVICE_URL = "http://unit.invalid";
  process.env.ATELIER_INTERNAL_SERVICE_TOKEN = "unit-token";
  t.after(() => {
    for (const [key, value] of [["COMMERCE_SERVICE_URL", previous.url], ["ATELIER_INTERNAL_SERVICE_TOKEN", previous.token]]) {
      if (value === undefined) delete process.env[key]; else process.env[key] = value;
    }
  });
  t.mock.method(globalThis, "fetch", async (_url, options) => {
    assert.equal(options.headers["x-service-token"], "unit-token");
    assert.equal(options.headers["x-correlation-id"], "correlation");
    return Response.json({ error: "Conflict" }, { status: 409 });
  });
  await assert.rejects(requestInternalService("commerce", "/test", { correlationId: "correlation" }), (e) => e instanceof InternalServiceError && e.status === 409);
  t.mock.restoreAll();
  t.mock.method(globalThis, "fetch", (_url, { signal }) => new Promise((_resolve, reject) => signal.addEventListener("abort", () => reject(signal.reason), { once: true })));
  await assert.rejects(requestInternalService("commerce", "/test", { timeoutMs: 5, correlationId: "correlation" }), (e) => e.status === 503 && e.correlationId === "correlation");
});
