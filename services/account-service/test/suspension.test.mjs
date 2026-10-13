import assert from "node:assert/strict";
import test from "node:test";
import { AdminUsersQuerySchema, ReactivateUserRequestSchema, SuspendUserRequestSchema } from "@atelier/contracts";
import { escapeLike } from "../src/infrastructure/user-admin-repository.ts";

const actor = "00000000-0000-4000-8000-000000000001";

test("escapeLike neutralises LIKE wildcards and the escape character", () => {
  assert.equal(escapeLike("50%_off\\"), "50\\%\\_off\\\\");
  assert.equal(escapeLike("plain"), "plain");
});

test("the users query caps the search text, accepts buyer/artist only and defaults paging", () => {
  assert.equal(AdminUsersQuerySchema.safeParse({ role: "buyer", q: "x".repeat(101) }).success, false);
  assert.equal(AdminUsersQuerySchema.safeParse({ role: "admin" }).success, false);
  const parsed = AdminUsersQuerySchema.parse({ role: "buyer" });
  assert.equal(parsed.page, 1);
  assert.equal(parsed.limit, 25);
  assert.equal(AdminUsersQuerySchema.safeParse({ role: "buyer", status: "suspended", from: "2026-09-16T00:00:00.000Z" }).success, true);
});

test("suspending needs a real reason and a valid actor", () => {
  assert.equal(SuspendUserRequestSchema.safeParse({ actorAuthUserId: actor, reason: "   " }).success, false);
  assert.equal(SuspendUserRequestSchema.safeParse({ actorAuthUserId: "nope", reason: "fraud" }).success, false);
  assert.equal(SuspendUserRequestSchema.safeParse({ actorAuthUserId: actor, reason: "x".repeat(501) }).success, false);
  assert.equal(SuspendUserRequestSchema.parse({ actorAuthUserId: actor, reason: "  fraud  " }).reason, "fraud");
  assert.equal(ReactivateUserRequestSchema.safeParse({ actorAuthUserId: actor }).success, true);
});
