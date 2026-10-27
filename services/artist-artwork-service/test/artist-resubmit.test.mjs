import assert from "node:assert/strict";
import test from "node:test";
import { ArtistResubmitRequestSchema } from "@atelier/contracts";

test("a resubmission message is trimmed and must be 1..1000 characters", () => {
  assert.equal(ArtistResubmitRequestSchema.safeParse({ message: "   " }).success, false);
  assert.equal(ArtistResubmitRequestSchema.safeParse({}).success, false);
  assert.equal(ArtistResubmitRequestSchema.safeParse({ message: "x".repeat(1001) }).success, false);
  assert.equal(ArtistResubmitRequestSchema.safeParse({ message: "x".repeat(1000) }).success, true);
  assert.equal(ArtistResubmitRequestSchema.parse({ message: "  fixed my portfolio  " }).message, "fixed my portfolio");
});
