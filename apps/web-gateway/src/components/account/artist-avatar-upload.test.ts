import assert from "node:assert/strict";
import { test } from "vitest";
import {
  ARTIST_AVATAR_UPLOAD_PATH,
  ARTIST_PROFILE_UPDATE_PATH,
  responseErrorMessage,
  responseImageUrl,
  validateArtistAvatarFile,
} from "./artist-avatar-upload";

const allowedTypes = ["image/jpeg", "image/png", "image/webp", "image/avif"];
const maxBytes = 5_000_000;

test("avatar validation preserves the upload MIME allow-list and 5 MB cap", () => {
  assert.equal(validateArtistAvatarFile({ type: "image/gif", size: 100 }, allowedTypes, maxBytes), "Unsupported image type 'image/gif'. Allowed: image/jpeg, image/png, image/webp, image/avif");
  assert.equal(validateArtistAvatarFile({ type: "image/png", size: maxBytes + 1 }, allowedTypes, maxBytes), "Image must be between 1 and 5000000 bytes");
  assert.equal(validateArtistAvatarFile({ type: "image/png", size: maxBytes }, allowedTypes, maxBytes), null);
});

test("response helpers accept upload and profile response shape variants", () => {
  assert.equal(responseImageUrl({ url: "https://example.test/avatar.png" }), "https://example.test/avatar.png");
  assert.equal(responseImageUrl({ artist: { imageUrl: "https://example.test/artist.png" } }), "https://example.test/artist.png");
  assert.equal(responseImageUrl({ artistProfile: { image_url: "https://example.test/profile.png" } }), "https://example.test/profile.png");
  assert.equal(responseErrorMessage({ error: "Profile update failed" }, "fallback"), "Profile update failed");
  assert.equal(responseErrorMessage({}, "fallback"), "fallback");
});

test("UI uses the existing upload relay and the assumed artist profile mutation route", () => {
  assert.equal(ARTIST_AVATAR_UPLOAD_PATH, "/api/uploads/image");
  assert.equal(ARTIST_PROFILE_UPDATE_PATH, "/api/artist/profile");
});
