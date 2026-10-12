import assert from "node:assert/strict";
import test from "node:test";
import { reviewArtist, reviewArtwork } from "../src/application/reviews.ts";

test("reviews preserve identity and availability while recording the decision", () => {
  for (const review of [reviewArtist, reviewArtwork]) {
    const source = { id: "id", verificationStatus: "pending", availability: "available" };
    const before = Date.now();
    const result = review(source, "rejected", "admin", "Missing provenance");
    assert.equal(result.id, source.id);
    assert.equal(result.availability, source.availability);
    assert.equal(result.verificationStatus, "rejected");
    assert.equal(result.reviewedBy, "admin");
    assert.equal(result.verificationNote, "Missing provenance");
    assert.ok(Date.parse(result.reviewedAt) >= before);
    assert.equal(source.verificationStatus, "pending");
  }
});
