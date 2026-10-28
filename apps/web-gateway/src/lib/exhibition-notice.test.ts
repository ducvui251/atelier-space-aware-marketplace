import { describe, expect, it } from "vitest";
import { exhibitionNotice } from "./exhibition-notice";

describe("exhibitionNotice", () => {
  it("an invitation names the room and host and opens the invitations page", () => {
    const notice = exhibitionNotice("exhibition_invited", { exhibitionId: "e1", exhibitionTitle: "Mùa thu", hostName: "Lan" });
    expect(notice?.title).toContain("Mùa thu");
    expect(notice?.body).toContain("Lan");
    expect(notice?.link).toBe("/exhibitions/invitations");
  });

  it("an answer tells the host who joined or declined, and links to the room", () => {
    const yes = exhibitionNotice("exhibition_invite_responded", { exhibitionId: "e1", exhibitionTitle: "Mùa thu", artistName: "Minh", accepted: true });
    const no = exhibitionNotice("exhibition_invite_responded", { exhibitionId: "e1", exhibitionTitle: "Mùa thu", artistName: "Minh", accepted: false });
    expect(yes?.title).not.toBe(no?.title);
    expect(yes?.title).toContain("Minh");
    expect(no?.title).toContain("Minh");
    expect(yes?.link).toBe("/exhibitions/manage/e1");
  });

  it("a removed member hears how many artworks came down, with no link to a room they cannot open", () => {
    const notice = exhibitionNotice("exhibition_member_removed", { exhibitionId: "e1", exhibitionTitle: "Mùa thu", placementsRemoved: 2 });
    expect(notice?.title).toContain("Mùa thu");
    expect(notice?.body).toContain("2");
    expect(notice?.link).toBeUndefined();
  });

  it("a withdrawn invitation is worded as withdrawn, not as a removal", () => {
    const notice = exhibitionNotice("exhibition_member_removed", { exhibitionId: "e1", exhibitionTitle: "Mùa thu", wasInvited: true, placementsRemoved: 0 });
    expect(notice?.title).toContain("thu hồi");
    expect(notice?.body).toBeUndefined();
  });

  it("a full room tells its host to open it", () => {
    const notice = exhibitionNotice("exhibition_filled_host", { exhibitionId: "e1", title: "Mùa thu" });
    expect(notice?.title).toContain("Mùa thu");
    expect(notice?.link).toBe("/exhibitions/manage/e1");
  });

  it("is null for other notification types", () => {
    expect(exhibitionNotice("new_follower", {})).toBeNull();
  });
});
