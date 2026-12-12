import * as React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

// Only I/O is mocked (auth, request headers, service clients). exhibition-access and exhibition-visibility stay real,
// so the page's decision comes from canViewForViewer with the real member and host-suspension lookups.
const mocks = vi.hoisted(() => ({
  getAuthUser: vi.fn(),
  findExhibitionBySlug: vi.fn(),
  listExhibitionPlacements: vi.fn(),
  listExhibitionMembers: vi.fn(),
  findArtist: vi.fn(),
}));
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("next/navigation", () => ({ notFound: () => { throw new Error("NEXT_NOT_FOUND"); } }));
vi.mock("@/lib/server/auth", () => ({ getAuthUser: mocks.getAuthUser, requireRole: vi.fn() }));
vi.mock("@/lib/gateway/clients/exhibition.client", () => ({
  findExhibitionBySlug: mocks.findExhibitionBySlug,
  findExhibitionById: vi.fn(),
  listExhibitionPlacements: mocks.listExhibitionPlacements,
  listExhibitionMembers: mocks.listExhibitionMembers,
}));
vi.mock("@/lib/gateway/clients/artwork.client", () => ({ findArtist: mocks.findArtist, findArtwork: vi.fn(), listPremadeArtworks: vi.fn() }));
vi.mock("@/components/exhibitions/ExhibitionLandingClient", () => ({ ExhibitionLandingClient: "exhibition-landing" }));

import { ServiceClientError } from "@/lib/gateway/http-client";
import ExhibitionPage from "./page";

type Status = "draft" | "artists" | "published" | "archived";
type Who = "anonymous" | "buyer" | "stranger" | "member" | "host";
type Outcome = "render" | "notFound";

const users: Record<Who, unknown> = {
  anonymous: null,
  buyer: { id: "u-buyer", role: "buyer" },
  stranger: { id: "u-stranger", role: "artist", artistId: "stranger" },
  member: { id: "u-member", role: "artist", artistId: "member" },
  host: { id: "u-host", role: "artist", artistId: "host" },
};

let hostSuspended = false;

function open(status: Status, who: Who) {
  mocks.findExhibitionBySlug.mockResolvedValue({ id: "room-1", slug: "private-room", title: "Private room", type: "private", status, creatorType: "artist", creatorId: "host", roomTemplateId: "any-room" });
  mocks.getAuthUser.mockResolvedValue(users[who]);
  return ExhibitionPage({ params: Promise.resolve({ slug: "private-room" }), searchParams: Promise.resolve({}) });
}

async function expectOutcome(status: Status, who: Who, outcome: Outcome) {
  if (outcome === "notFound") await expect(open(status, who)).rejects.toThrow("NEXT_NOT_FOUND");
  else expect(await open(status, who)).toMatchObject({ type: "exhibition-landing", props: { exhibition: { id: "room-1", status } } });
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal("React", React);
  hostSuspended = false;
  mocks.listExhibitionPlacements.mockResolvedValue([]);
  mocks.findArtist.mockImplementation(async (id: string) => ({ id, displayName: id, verificationStatus: "verified", suspended: id === "host" && hostSuspended }));
  // Mirrors the service: the member list is only readable by the host or an accepted member, anyone else gets 403.
  mocks.listExhibitionMembers.mockImplementation(async (_id: string, actor: { id: string }) => {
    if (actor.id === "host" || actor.id === "member") return [];
    throw new ServiceClientError("Forbidden", "room-preview", 403, "test");
  });
});

describe("TC44 private room page /exhibitions/[slug]", () => {
  const matrix: [Status, Who, Outcome][] = [
    ["draft", "anonymous", "notFound"], ["draft", "buyer", "notFound"], ["draft", "stranger", "notFound"], ["draft", "member", "notFound"], ["draft", "host", "notFound"],
    ["artists", "anonymous", "notFound"], ["artists", "buyer", "notFound"], ["artists", "stranger", "notFound"], ["artists", "member", "render"], ["artists", "host", "render"],
    ["published", "anonymous", "render"], ["published", "buyer", "render"], ["published", "stranger", "render"], ["published", "member", "render"], ["published", "host", "render"],
    ["archived", "anonymous", "notFound"], ["archived", "buyer", "notFound"], ["archived", "stranger", "notFound"], ["archived", "member", "notFound"], ["archived", "host", "notFound"],
  ];

  it.each(matrix)("TC44: %s room, %s -> %s", expectOutcome);

  it("TC44: the member check asks for this room's member list as that artist", async () => {
    await expectOutcome("artists", "member", "render");
    expect(mocks.listExhibitionMembers).toHaveBeenCalledWith("room-1", { id: "member", role: "artist" });
  });

  it("RF TC44: a published room of a suspended host is notFound for a buyer", async () => {
    hostSuspended = true;
    await expectOutcome("published", "buyer", "notFound");
    expect(mocks.findArtist).toHaveBeenCalledWith("host");
  });
});
