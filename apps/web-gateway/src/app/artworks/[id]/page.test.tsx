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

it("asks only for four available works of the same styles (not the whole catalog), drops itself and shows three", async () => {
  const candidate = (id: string) => ({ id, availability: "available", style: ["Landscape"] });
  clients.listArtworks.mockResolvedValue([candidate("source"), candidate("one"), candidate("two"), candidate("three")]);
  const page = await ArtworkDetailPage({ params: Promise.resolve({ id: source.id }) });
  expect(clients.listArtworks).toHaveBeenCalledWith({ availability: "available", style: ["Landscape"], limit: 4 });
  expect(page.props.related).toEqual([candidate("one"), candidate("two"), candidate("three")]);
});

it("has no related works, and asks for none, when the artwork has no style", async () => {
  clients.findArtwork.mockResolvedValue({ ...source, style: [] });
  const page = await ArtworkDetailPage({ params: Promise.resolve({ id: source.id }) });
  expect(clients.listArtworks).not.toHaveBeenCalled();
  expect(page.props.related).toEqual([]);
});

it("does not mask unexpected application errors or primary artwork failures", async () => {
  clients.listArtworks.mockRejectedValue(new Error("Unexpected bug"));
  await expect(ArtworkDetailPage({ params: Promise.resolve({ id: source.id }) })).rejects.toThrow("Unexpected bug");
  clients.findArtwork.mockRejectedValue(new ServiceClientError("Unavailable", "artist-artwork", 503, "test"));
  await expect(ArtworkDetailPage({ params: Promise.resolve({ id: source.id }) })).rejects.toThrow("Unavailable");
});
