import assert from "node:assert/strict";
import test from "node:test";
import { getAdminStats, getOpenComplaints } from "../src/domain/moderation-rules.ts";

test("moderation counts only open complaints without changing input", () => {
  const complaints = [{ id: "open", status: "open" }, { id: "resolved", status: "resolved" }];
  assert.deepEqual(getOpenComplaints(complaints), [complaints[0]]);
  assert.deepEqual(getAdminStats({ users: [1, 2], artists: [1], artworks: [], orders: [1], complaints }), { users: 2, artists: 1, artworks: 0, orders: 1, openComplaints: 1 });
  assert.equal(complaints.length, 2);
});
