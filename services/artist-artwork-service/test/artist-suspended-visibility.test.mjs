import assert from "node:assert/strict";
import test from "node:test";
import { ArtistSuspensionRequestSchema } from "@atelier/contracts";
import { publicArtistWhere, publicArtworkWhere } from "../src/infrastructure/catalog-repository.ts";

test("the suspension request is a plain boolean", () => {
  assert.equal(ArtistSuspensionRequestSchema.safeParse({ suspended: true }).success, true);
  assert.equal(ArtistSuspensionRequestSchema.safeParse({ suspended: "yes" }).success, false);
  assert.equal(ArtistSuspensionRequestSchema.safeParse({}).success, false);
});

test("public artwork listings are verified work of artists who are not suspended", () => {
  const where = publicArtworkWhere({});
  assert.match(where, /a\.verification_status = 'verified'/);
  assert.match(where, /not ap\.suspended/);
});

test("public artwork listings leave out AI-labelled works, which are display-only", () => {
  const where = publicArtworkWhere({});
  assert.match(where, /not \(ai_detection_status <> 'cleared'/);
  assert.match(where, /creation_method = 'ai_generated'/);
  assert.match(where, /ai_detection_status in \('detected', 'disputed', 'confirmed_ai'\)/);
});

test("the admin view (all statuses) is never narrowed by suspension", () => {
  assert.equal(publicArtworkWhere({ includeAllStatuses: true }), "");
  assert.equal(publicArtistWhere({ includeAllStatuses: true }), "");
});

test("the public artist list hides suspended artists", () => {
  const where = publicArtistWhere({});
  assert.match(where, /verification_status = 'verified'/);
  assert.match(where, /not suspended/);
});
