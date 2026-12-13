import { describe, expect, it } from "vitest";
import type { Exhibition } from "@atelier/contracts";
import { canViewForViewer, withVisibleHosts } from "./exhibition-visibility";

const room = (status: Exhibition["status"], type: Exhibition["type"] = "private", creatorType: Exhibition["creatorType"] = type === "private" ? "artist" : "admin") => ({ type, status, creatorType, creatorId: "host", id: "room" });
const deps = (over: Partial<{ member: boolean; hostSuspended: boolean }> = {}) => ({
  isAcceptedMember: async () => over.member ?? false,
  isHostSuspended: async () => over.hostSuspended ?? false,
});

describe("canViewForViewer", () => {
  it("a stranger, a guest and a buyer never see a private room before it is published", async () => {
    for (const status of ["draft", "artists"] as const) {
      expect(await canViewForViewer(room(status), { audience: "public" }, deps())).toBe(false);
      expect(await canViewForViewer(room(status), { audience: "artist", artistId: "stranger" }, deps())).toBe(false);
    }
  });

  it("the host sees every state and an accepted member sees the members' stage", async () => {
    expect(await canViewForViewer(room("draft"), { audience: "artist", artistId: "host" }, deps())).toBe(true);
    expect(await canViewForViewer(room("artists"), { audience: "artist", artistId: "m" }, deps({ member: true }))).toBe(true);
    expect(await canViewForViewer(room("draft"), { audience: "artist", artistId: "m" }, deps({ member: true }))).toBe(false);
  });

  it("the membership lookup only runs when it could change the answer", async () => {
    let lookups = 0;
    const counting = { ...deps(), isAcceptedMember: async () => { lookups++; return true; } };
    await canViewForViewer(room("published"), { audience: "public" }, counting);
    await canViewForViewer(room("artists"), { audience: "artist", artistId: "host" }, counting);
    await canViewForViewer(room("artists"), { audience: "public" }, counting);
    expect(lookups).toBe(0);
  });

  it("a published private room is for everyone, except when its host is suspended (admins still see it)", async () => {
    expect(await canViewForViewer(room("published"), { audience: "public" }, deps())).toBe(true);
    expect(await canViewForViewer(room("published"), { audience: "public" }, deps({ hostSuspended: true }))).toBe(false);
    expect(await canViewForViewer(room("published"), { audience: "admin" }, deps({ hostSuspended: true }))).toBe(true);
  });

  it("admin group rooms keep today's rules and never look anything up", async () => {
    const never = { isAcceptedMember: async () => { throw new Error("no lookup"); }, isHostSuspended: async () => { throw new Error("no lookup"); } };
    expect(await canViewForViewer(room("artists", "public"), { audience: "artist", artistId: "a" }, never)).toBe(true);
    expect(await canViewForViewer(room("artists", "public"), { audience: "public" }, never)).toBe(false);
    expect(await canViewForViewer(room("published", "individual"), { audience: "public" }, never)).toBe(true);
  });

  it("opens an artist's themed draft to its host and its open call to other verified artists", async () => {
    const draft = room("draft", "public", "artist");
    const open = room("artists", "public", "artist");
    expect(await canViewForViewer(draft, { audience: "artist", artistId: "host" }, deps())).toBe(true);
    expect(await canViewForViewer(draft, { audience: "artist", artistId: "guest" }, deps())).toBe(false);
    expect(await canViewForViewer(open, { audience: "artist", artistId: "guest" }, deps())).toBe(true);
    expect(await canViewForViewer(open, { audience: "artist", artistId: "guest" }, deps({ hostSuspended: true }))).toBe(false);
  });
});

describe("withVisibleHosts", () => {
  const items = [room("published"), { ...room("published"), id: "x", creatorId: "gone" }, room("published", "public"), room("published", "individual")] as Exhibition[];

  it("drops private rooms of suspended hosts and keeps everything else", async () => {
    const kept = await withVisibleHosts(items, async host => host === "gone");
    expect(kept.map(item => `${item.type}:${item.creatorId}`)).toEqual(["private:host", "public:host", "individual:host"]);
  });

  it("asks once per host, and never for admin or curated rooms", async () => {
    const asked: string[] = [];
    await withVisibleHosts([room("published"), room("published"), room("published", "public")] as Exhibition[], async host => { asked.push(host); return false; });
    expect(asked).toEqual(["host"]);
    await withVisibleHosts([room("published", "public")] as Exhibition[], async () => { throw new Error("no lookup"); });
  });

  it("a failed lookup hides that host's private rooms only", async () => {
    const kept = await withVisibleHosts(items, async host => { if (host === "gone") throw new Error("directory down"); return false; });
    expect(kept.map(item => item.creatorId)).toEqual(["host", "host", "host"]);
    const allDown = await withVisibleHosts(items, async () => { throw new Error("directory down"); });
    expect(allDown.map(item => item.type)).toEqual(["public", "individual"]);
  });
});
