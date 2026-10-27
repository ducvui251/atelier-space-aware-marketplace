import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { NOTIFICATION_FEED_LIMIT } from "../src/notification-feed.ts";

test("the bell shows the 20 most recent notifications", () => {
  assert.equal(NOTIFICATION_FEED_LIMIT, 20);
});

test("the feed query uses that limit by default, newest first", () => {
  const source = readFileSync(new URL("../src/infrastructure/recommendation-repository.ts", import.meta.url), "utf8");
  const feed = source.slice(source.indexOf("export async function listNotifications"), source.indexOf("export async function markNotificationsRead"));
  assert.match(feed, /limit = NOTIFICATION_FEED_LIMIT/);
  assert.match(feed, /order by created_at desc limit \$3/);
});
