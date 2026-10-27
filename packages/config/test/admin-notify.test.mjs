import assert from "node:assert/strict";
import test from "node:test";
import { AdminNotificationCreateSchema } from "@atelier/contracts";
import { notifyAdmin } from "../src/admin-notify.ts";

test("posts the notification to the admin service", async () => {
  const calls = [];
  await notifyAdmin({ type: "ArtistSignedUp", title: "New artist signed up", body: "Maria Wood", link: "/admin/artists/pending" }, async (service, path, options) => { calls.push([service, path, options.method, options.body]); return {}; });
  assert.deepEqual(calls, [["admin", "/v1/admin/notifications", "POST", { type: "ArtistSignedUp", title: "New artist signed up", body: "Maria Wood", link: "/admin/artists/pending" }]]);
});

test("never throws: a notification must not break the action that caused it", async () => {
  await assert.doesNotReject(() => notifyAdmin({ type: "X", title: "t" }, async () => { throw new Error("admin down"); }));
});

test("the notification schema keeps text bounded and links on this site", () => {
  assert.equal(AdminNotificationCreateSchema.safeParse({ type: "A", title: "t", link: "/admin/orders" }).success, true);
  assert.equal(AdminNotificationCreateSchema.safeParse({ type: "A", title: "t", link: "https://evil.example" }).success, false);
  assert.equal(AdminNotificationCreateSchema.safeParse({ type: "A", title: "t", link: "//evil.example" }).success, false);
  assert.equal(AdminNotificationCreateSchema.safeParse({ type: "A", title: "t", link: "/\\evil.example" }).success, false); // browsers read /\ as //
  assert.equal(AdminNotificationCreateSchema.safeParse({ type: "A", title: "" }).success, false);
  assert.equal(AdminNotificationCreateSchema.safeParse({ type: "A", title: "x".repeat(121) }).success, false);
  assert.equal(AdminNotificationCreateSchema.safeParse({ type: "A", title: "t", body: "x".repeat(301) }).success, false);
  assert.equal(AdminNotificationCreateSchema.parse({ type: "A", title: " t " }).title, "t");
});
