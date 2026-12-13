import { beforeEach, describe, expect, it, vi } from "vitest";

const requestService = vi.fn();
vi.mock("../http-client", () => ({ requestService: (...args: unknown[]) => requestService(...args), ServiceClientError: class extends Error { status = 0; } }));
const findArtist = vi.fn(async (id: string) => ({ id, suspended: id === "suspended" }));
vi.mock("./artwork.client", () => ({ listPremadeArtworks: async () => [], findArtist: (id: string) => findArtist(id) }));

import { inviteExhibitionMember, listManageableExhibitions, listPublishedExhibitions, listArtistOpenExhibitions, listInvitedExhibitions, listMemberExhibitions, removeExhibitionMember, respondToExhibitionInvite } from "./exhibition.client";

beforeEach(() => requestService.mockReset());

describe("exhibition client", () => {
  it("lists themed groups run by admins and active artist hosts when open for artists", async () => {
    requestService.mockResolvedValue({ items: [{ id: "a", type: "public", creatorType: "admin" }, { id: "b", type: "private" }, { id: "c", type: "individual" }, { id: "d", type: "public", creatorType: "artist", creatorId: "host" }, { id: "e", type: "public", creatorType: "artist", creatorId: "suspended" }] });
    expect((await listArtistOpenExhibitions()).map(item => item.id)).toEqual(["a", "d"]);
  });

  it("member and invitation lists are asked for by artist id", async () => {
    requestService.mockResolvedValue({ items: [] });
    await listMemberExhibitions("a/b");
    await listInvitedExhibitions("a/b");
    expect(requestService.mock.calls[0][1]).toBe("/v1/room-preview/exhibitions?memberId=a%2Fb");
    expect(requestService.mock.calls[1][1]).toBe("/v1/room-preview/exhibitions?inviteeId=a%2Fb");
  });

  it("an artist's list has their own rooms, joined group rooms and member rooms once each, but not a draft they are only a member of", async () => {
    const row = (id: string, status: string) => ({ id, status });
    requestService.mockImplementation(async (_service: string, path: string) => {
      if (!path) return { items: [] };
      if (path.includes("status=artists")) return { items: [{ ...row("public", "artists"), type: "public" }, { ...row("open-call", "artists"), type: "public" }, { ...row("strangers-private", "artists"), type: "private" }] };
      if (path.includes("creatorId")) return { items: [row("mine", "draft")] };
      if (path.includes("participantId")) return { items: [row("public", "artists"), row("public-draft", "draft")] };
      return { items: [row("mine", "draft"), row("theirs", "artists"), row("theirs-draft", "draft")] };
    });
    const items = await listManageableExhibitions({ id: "a", role: "artist" });
    const ids = items.map(item => item.id);
    expect(ids).toEqual(["mine", "public", "theirs", "open-call"]);
    expect(items.filter(item => "openToJoin" in item).map(item => item.id)).toEqual(["open-call"]);
  });

  it("the public list leaves out a private room whose host is suspended", async () => {
    requestService.mockResolvedValue({ items: [{ id: "ok", type: "private", creatorId: "host" }, { id: "hidden", type: "private", creatorId: "suspended" }, { id: "admin", type: "public", creatorId: "x" }] });
    expect((await listPublishedExhibitions()).map(item => item.id)).toEqual(["ok", "admin"]);
  });

  it("invite, answer and remove carry the signed-in actor to the service", async () => {
    requestService.mockResolvedValue({});
    const actor = { id: "host", role: "artist" as const };
    await inviteExhibitionMember("e1", actor, "guest");
    await respondToExhibitionInvite("e1", actor, true);
    await removeExhibitionMember("e1", actor, "guest");
    const [invite, respond, remove] = requestService.mock.calls;
    expect(invite[1]).toBe("/v1/room-preview/exhibitions/e1/members?requesterId=host&requesterRole=artist");
    expect(invite[2]).toMatchObject({ method: "POST", body: { artistId: "guest" } });
    expect(respond[1]).toContain("/members/respond?requesterId=host");
    expect(respond[2]).toMatchObject({ method: "POST", body: { accept: true } });
    expect(remove[1]).toBe("/v1/room-preview/exhibitions/e1/members/guest?requesterId=host&requesterRole=artist");
    expect(remove[2]).toMatchObject({ method: "DELETE" });
  });
});
