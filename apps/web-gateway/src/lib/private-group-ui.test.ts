import { describe, expect, it } from "vitest";
import { canOpenRoom, canSetMusic, exhibitionEditHref, exhibitionStatusLabel, exhibitionTypeLabel, exhibitionTypeOptions, memberStatusView, publishOptions, seatLabel, seatsUsed } from "./private-group-ui";

describe("seats", () => {
  it("counts the host plus invited and joined artists", () => {
    expect(seatsUsed([{ status: "invited" }, { status: "accepted" }, { status: "declined" }, { status: "removed" }, { status: "left" }])).toBe(3);
    expect(seatsUsed([])).toBe(1);
  });
  it("words the count against the limit of 6", () => {
    expect(seatLabel(4)).toBe("4 of 6 seats used");
  });
});

describe("memberStatusView", () => {
  it("gives every status an icon and a word, so colour is never the only signal", () => {
    for (const status of ["invited", "accepted", "declined", "removed", "left"] as const) {
      const view = memberStatusView(status);
      expect(view.label.length).toBeGreaterThan(2);
      expect(view.icon).toBeTruthy();
    }
    expect(memberStatusView("accepted").label).toBe("Joined");
    expect(memberStatusView("invited").label).toBe("Invited");
  });
});

describe("canOpenRoom", () => {
  it("needs one joined artist besides the host", () => {
    expect(canOpenRoom(0)).toBe(false);
    expect(canOpenRoom(1)).toBe(true);
  });
});

describe("exhibitionTypeOptions", () => {
  it("offers admins curated and group, and artists curated and private group", () => {
    expect(exhibitionTypeOptions("admin").map(option => option.type)).toEqual(["individual", "public"]);
    expect(exhibitionTypeOptions("artist").map(option => option.type)).toEqual(["individual", "private"]);
    expect(exhibitionTypeOptions("artist")[1].title).toBe("Private group");
  });
});

describe("exhibitionEditHref", () => {
  const room = (type: "individual" | "public" | "private", creatorId = "host") => ({ id: "e1", type, creatorId });
  it("sends the host of a private room to the editor and its members to the contribution page", () => {
    expect(exhibitionEditHref(room("private"), { role: "artist", artistId: "host" })).toBe("/exhibitions/manage/e1");
    expect(exhibitionEditHref(room("private"), { role: "artist", artistId: "member" })).toBe("/exhibitions/contribute/e1");
  });
  it("keeps the other rooms as they are", () => {
    expect(exhibitionEditHref(room("public"), { role: "artist", artistId: "a" })).toBe("/exhibitions/contribute/e1");
    expect(exhibitionEditHref(room("public"), { role: "admin" })).toBe("/exhibitions/manage/e1");
    expect(exhibitionEditHref(room("individual", "a"), { role: "artist", artistId: "a" })).toBe("/exhibitions/manage/e1");
  });
});

describe("canSetMusic", () => {
  const room = (type: "individual" | "public" | "private", creatorId = "a") => ({ type, creatorId });
  it("lets an admin choose the music of any exhibition", () => {
    for (const type of ["individual", "public", "private"] as const) expect(canSetMusic(room(type, "someone"), { role: "admin" })).toBe(true);
  });
  it("lets an artist choose it for their own curated and private-group exhibitions", () => {
    expect(canSetMusic(room("individual"), { role: "artist", artistId: "a" })).toBe(true);
    expect(canSetMusic({ creatorId: "a" }, { role: "artist", artistId: "a" })).toBe(true);
    expect(canSetMusic(room("private"), { role: "artist", artistId: "a" })).toBe(true);
  });
  it("does not let an artist choose it for a group exhibition (set up by the admin), for someone else's room, or for a visitor", () => {
    expect(canSetMusic(room("public"), { role: "artist", artistId: "a" })).toBe(false);
    expect(canSetMusic(room("private", "host"), { role: "artist", artistId: "member" })).toBe(false);
    expect(canSetMusic(room("individual"), { role: "customer" })).toBe(false);
    expect(canSetMusic(room("individual"), {})).toBe(false);
  });
});

describe("labels", () => {
  it("names the room kind and the stage", () => {
    expect(exhibitionTypeLabel("private")).toBe("Private group");
    expect(exhibitionTypeLabel("public")).toBe("Group Exhibition");
    expect(exhibitionTypeLabel("individual")).toBe("Curated Exhibition");
    expect(exhibitionStatusLabel({ type: "private", status: "artists" })).toBe("Open for members");
    expect(exhibitionStatusLabel({ type: "public", status: "artists" })).toBe("Open for Artists");
    expect(exhibitionStatusLabel({ type: "private", status: "draft" })).toBe("draft");
  });
  it("offers the publish audiences of each group kind", () => {
    expect(publishOptions("private").map(option => option.label)).toEqual(["Open for members", "Open for everyone"]);
    expect(publishOptions("public").map(option => option.label)).toEqual(["Open for Artists", "Open for Everyone"]);
  });
});
