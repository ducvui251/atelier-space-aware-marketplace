import assert from "node:assert/strict";
import test from "node:test";
import { routeTemplate } from "../src/telemetry.ts";
test("telemetry uses registered templates and never unknown paths or query values", () => {
  assert.equal(routeTemplate("/v1/artist-artwork/artworks/secret?token=secret"), "/v1/artist-artwork/artworks/:id");
  assert.equal(routeTemplate("/unknown/private-email@example.com"), "unmatched");
});
