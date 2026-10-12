import * as React from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const clients = vi.hoisted(() => ({ findArtwork: vi.fn(), findArtist: vi.fn(), listArtworks: vi.fn() }));
vi.mock("@/lib/gateway/clients/artwork.client", () => clients);
vi.mock("@/components/artwork/ArtworkDetailClient", () => ({ ArtworkDetailClient: () => null }));
vi.mock("next/navigation", () => ({ notFound: () => { throw new Error("NOT_FOUND"); } }));

import ArtworkDetailPage from "./page";
import { ServiceClientError } from "@/lib/gateway/http-client";

const source = { id: "source", artistId: "artist", verificationStatus: "verified", style: ["Landscape"] };
beforeEach(() => {
  vi.stubGlobal("React", React);
  vi.resetAllMocks();
  clients.findArtwork.mockResolvedValue(source);
  clients.findArtist.mockResolvedValue(null);
});
afterEach(() => vi.unstubAllGlobals());

it("keeps the artwork detail available when the optional related-artwork request times out", async () => {
  clients.listArtworks.mockRejectedValue(new ServiceClientError("This operation was aborted", "artist-artwork", 503, "test"));
  const page = await ArtworkDetailPage({ params: Promise.resolve({ id: source.id }) });
  expect(page.props.artwork).toEqual(source);
  expect(page.props.related).toEqual([]);
});

it("preserves the existing shared-style available-artwork order and three-item limit", async () => {
  const candidate = (id: string, availability = "available", style = ["Landscape"]) => ({ id, availability, style });
  const expected = [candidate("one"), candidate("two"), candidate("three")];
  clients.listArtworks.mockResolvedValue([candidate("source"), candidate("sold", "sold"), candidate("other", "available", ["Abstract"]), ...expected, candidate("four")]);
  const page = await ArtworkDetailPage({ params: Promise.resolve({ id: source.id }) });
  expect(page.props.related).toEqual(expected);
});

it("does not mask unexpected application errors or primary artwork failures", async () => {
  clients.listArtworks.mockRejectedValue(new Error("Unexpected bug"));
  await expect(ArtworkDetailPage({ params: Promise.resolve({ id: source.id }) })).rejects.toThrow("Unexpected bug");
  clients.findArtwork.mockRejectedValue(new ServiceClientError("Unavailable", "artist-artwork", 503, "test"));
  await expect(ArtworkDetailPage({ params: Promise.resolve({ id: source.id }) })).rejects.toThrow("Unavailable");
});
