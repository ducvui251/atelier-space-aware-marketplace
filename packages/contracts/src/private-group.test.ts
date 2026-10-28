import { describe, expect, it } from "vitest";
import { canViewExhibition, exhibitionTransitionError } from "./exhibition-lifecycle";
import { isGroupExhibition, privateGroupInviteError, privateGroupOpenError, privateGroupRoomCapError } from "./private-group";

describe("isGroupExhibition", () => {
  it("is true for both group kinds and false for curated rooms", () => {
    expect(isGroupExhibition("public")).toBe(true);
    expect(isGroupExhibition("private")).toBe(true);
    expect(isGroupExhibition("individual")).toBe(false);
    expect(isGroupExhibition(undefined)).toBe(false);
  });
});

describe("privateGroupInviteError", () => {
  const base = { seatsUsed: 3, hostId: "host", artistId: "guest" };
  it("allows an invite while a seat is free", () => {
    expect(privateGroupInviteError(base)).toBeNull();
    expect(privateGroupInviteError({ ...base, seatsUsed: 5 })).toBeNull();
  });
  it("refuses when all 6 seats (host included) are used", () => {
    expect(privateGroupInviteError({ ...base, seatsUsed: 6 })).toMatch(/6/);
  });
  it("refuses the host and artists already invited or joined", () => {
    expect(privateGroupInviteError({ ...base, artistId: "host" })).not.toBeNull();
    expect(privateGroupInviteError({ ...base, existing: "invited" })).not.toBeNull();
    expect(privateGroupInviteError({ ...base, existing: "accepted" })).not.toBeNull();
  });
  it("allows inviting again after a decline, removal or leaving", () => {
    for (const existing of ["declined", "removed", "left"] as const) expect(privateGroupInviteError({ ...base, existing })).toBeNull();
  });
});

describe("privateGroupOpenError", () => {
  it("needs at least one accepted member besides the host", () => {
    expect(privateGroupOpenError({ acceptedMembers: 0 })).not.toBeNull();
    expect(privateGroupOpenError({ acceptedMembers: 1 })).toBeNull();
  });
});

describe("private room visibility", () => {
  const room = (status: "draft" | "artists" | "published" | "archived") => ({ type: "private" as const, status, creatorId: "host" });
  it("draft is for the host and admin only", () => {
    expect(canViewExhibition(room("draft"), "admin")).toBe(true);
    expect(canViewExhibition(room("draft"), "artist", { artistId: "host" })).toBe(true);
    expect(canViewExhibition(room("draft"), "artist", { artistId: "other", acceptedMember: true })).toBe(false);
    expect(canViewExhibition(room("draft"), "public")).toBe(false);
  });
  it("the members' stage is for the host, accepted members and admin", () => {
    expect(canViewExhibition(room("artists"), "artist", { artistId: "m", acceptedMember: true })).toBe(true);
    expect(canViewExhibition(room("artists"), "artist", { artistId: "host" })).toBe(true);
    expect(canViewExhibition(room("artists"), "artist", { artistId: "stranger" })).toBe(false);
    expect(canViewExhibition(room("artists"), "artist")).toBe(false);
    expect(canViewExhibition(room("artists"), "public")).toBe(false);
  });
  it("published is for everyone, archived stays with the group", () => {
    for (const audience of ["public", "artist", "admin"] as const) expect(canViewExhibition(room("published"), audience)).toBe(true);
    expect(canViewExhibition(room("archived"), "public")).toBe(false);
    expect(canViewExhibition(room("archived"), "artist", { artistId: "m", acceptedMember: true })).toBe(true);
  });
  it("uses the group transition table", () => {
    expect(exhibitionTransitionError({ type: "private", status: "draft" }, "artists")).toBeNull();
    expect(exhibitionTransitionError({ type: "private", status: "artists" }, "draft")).not.toBeNull();
  });
});

describe("privateGroupRoomCapError", () => {
  it("allows up to 3 open rooms per host", () => {
    expect(privateGroupRoomCapError(2)).toBeNull();
    expect(privateGroupRoomCapError(3)).toMatch(/3/);
  });
});
