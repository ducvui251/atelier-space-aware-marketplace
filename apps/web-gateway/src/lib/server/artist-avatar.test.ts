import assert from "node:assert/strict";
import { test } from "vitest";
import { isOwnedArtistAvatarUrl } from "./artist-avatar.ts";

const userId = "00000000-0000-4000-8000-000000000001";
const digest = "a".repeat(64);
const base = "https://zsfhbjivxanyxqyszfdr.supabase.co";

test("accepts a content-addressed upload in the authenticated artist folder", () => {
  assert.equal(
    isOwnedArtistAvatarUrl(
      base + "/storage/v1/object/public/artwork-images/artist-" + userId + "/" + digest + ".png",
      userId,
      base,
    ),
    true,
  );
});

test("rejects another artist folder, arbitrary URLs, and query strings", () => {
  assert.equal(
    isOwnedArtistAvatarUrl(
      base + "/storage/v1/object/public/artwork-images/artist-00000000-0000-4000-8000-000000000002/" + digest + ".png",
      userId,
      base,
    ),
    false,
  );
  assert.equal(isOwnedArtistAvatarUrl("https://example.com/avatar.png", userId, base), false);
  assert.equal(
    isOwnedArtistAvatarUrl(
      base + "/storage/v1/object/public/artwork-images/artist-" + userId + "/" + digest + ".png?x=1",
      userId,
      base,
    ),
    false,
  );
});
