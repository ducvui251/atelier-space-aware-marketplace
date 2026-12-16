import { describe, expect, it } from "vitest";
import { canOpenRoom, canManageRoom, exhibitionEditHref, exhibitionStatusLabel, exhibitionTypeLabel, exhibitionTypeOptions, memberStatusView, publishOptions, seatLabel, seatsUsed } from "./private-group-ui";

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
  it("offers curated and themed group exhibitions", () => {
    expect(exhibitionTypeOptions.map(({ type, title }) => [type, title])).toEqual([["individual", "Curated Exhibition"], ["private", "Group Exhibition"], ["public", "Open-call Group Exhibition"]]);
  });
});

describe("exhibitionEditHref", () => {
  const room = (type: "individual" | "public" | "private", creatorId = "host") => ({ id: "e1", type, creatorId, creatorType: "artist" as const });
  it("sends group hosts to the editor and other artists to the contribution page", () => {
    expect(exhibitionEditHref(room("private"), { role: "artist", artistId: "host" })).toBe("/exhibitions/manage/e1");
    expect(exhibitionEditHref(room("private"), { role: "artist", artistId: "member" })).toBe("/exhibitions/contribute/e1");
    expect(exhibitionEditHref(room("public"), { role: "artist", artistId: "host" })).toBe("/exhibitions/manage/e1");
  });
  it("keeps the other rooms as they are", () => {
    expect(exhibitionEditHref(room("public"), { role: "artist", artistId: "a" })).toBe("/exhibitions/contribute/e1");
    expect(exhibitionEditHref(room("public"), { role: "admin" })).toBe("/exhibitions/manage/e1");
    expect(exhibitionEditHref(room("individual", "a"), { role: "artist", artistId: "a" })).toBe("/exhibitions/manage/e1");
  });
});

describe("canManageRoom", () => {
  const room = { creatorType: "artist" as const, creatorId: "host" };
  it("allows admins and the room's artist owner to manage it", () => {
    expect(canManageRoom(room, { role: "admin" })).toBe(true);
    expect(canManageRoom(room, { role: "artist", artistId: "host" })).toBe(true);
    expect(canManageRoom(room, { role: "artist", artistId: "guest" })).toBe(false);
    expect(canManageRoom({ ...room, creatorType: "admin" }, { role: "artist", artistId: "host" })).toBe(false);
    expect(canManageRoom(room, {})).toBe(false);
  });
});

describe("labels", () => {
  it("names the room kind and the stage", () => {
    expect(exhibitionTypeLabel("private")).toBe("Group Exhibition");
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
