import test from "node:test";
import assert from "node:assert/strict";
import { exhibitionNotificationFor } from "../src/exhibition-notifications.ts";

const host = "11111111-1111-4111-8111-111111111111";
const artist = "22222222-2222-4222-8222-222222222222";

test("an invitation goes to the invited artist", () => {
  assert.deepEqual(exhibitionNotificationFor({ type: "ExhibitionInvited", payload: { hostId: host, artistId: artist } }), { recipientId: artist, type: "exhibition_invited" });
});

test("an answer goes to the host", () => {
  assert.deepEqual(exhibitionNotificationFor({ type: "ExhibitionInviteResponded", payload: { hostId: host, artistId: artist, accepted: true } }), { recipientId: host, type: "exhibition_invite_responded" });
});

test("a removed member is told, unless they left on their own", () => {
  assert.deepEqual(exhibitionNotificationFor({ type: "ExhibitionMemberRemoved", payload: { hostId: host, artistId: artist, removedBy: "host" } }), { recipientId: artist, type: "exhibition_member_removed" });
  assert.equal(exhibitionNotificationFor({ type: "ExhibitionMemberRemoved", payload: { hostId: host, artistId: artist, removedBy: "self" } }), null);
});

test("a full private room tells its host; an admin-room event is not for artists", () => {
  assert.deepEqual(exhibitionNotificationFor({ type: "ExhibitionFilled", payload: { hostId: host } }), { recipientId: host, type: "exhibition_filled_host" });
  assert.equal(exhibitionNotificationFor({ type: "ExhibitionFilled", payload: { exhibitionId: "x" } }), null);
});

test("a removed artwork still goes to its artist, and unrelated events to nobody", () => {
  assert.deepEqual(exhibitionNotificationFor({ type: "ExhibitionArtworkRemoved", payload: { artistId: artist } }), { recipientId: artist, type: "exhibition_artwork_removed" });
  assert.equal(exhibitionNotificationFor({ type: "OrderCreated", payload: {} }), null);
});
