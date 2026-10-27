import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ArtworkDetailBody, DeleteArtworkView, deleteErrorMessage, type DeleteState } from "./AdminArtworkModal";
import type { Artwork } from "@/types";

beforeEach(() => vi.stubGlobal("React", React));

const artwork = {
  id: "a1", title: "Autumn Landscape", artist: "Maria Wood", artistId: "ar1", price: 931, currency: "USD", medium: "Oil on canvas", editionType: "original",
  widthCm: 40, heightCm: 30, year: 1888, description: "A quiet valley", imageUrl: "/a.jpg", verificationStatus: "verified", availability: "available",
  createdAt: "2026-09-01T10:00:00Z", updatedAt: "2026-09-02T10:00:00Z",
} as unknown as Artwork;

describe("ArtworkDetailBody", () => {
  it("shows the artwork's details in one popup so the admin does not scroll a long form", () => {
    const html = renderToStaticMarkup(<ArtworkDetailBody artwork={artwork} />);
    for (const text of ["Autumn Landscape", "Maria Wood", "$931", "Oil on canvas", "Original", "40 × 30 cm", "1888", "A quiet valley", ">verified<"]) expect(html).toContain(text);
  });

  it("shows the rejection reason of a rejected artwork", () => {
    const html = renderToStaticMarkup(<ArtworkDetailBody artwork={{ ...artwork, verificationStatus: "rejected", verificationNote: "Image too small" } as Artwork} />);
    expect(html).toContain("Image too small");
  });
});

const idle: DeleteState = { confirming: false, busy: false, error: null };
const view = (state: Partial<DeleteState> = {}) => renderToStaticMarkup(<DeleteArtworkView state={{ ...idle, ...state }} onAsk={() => {}} onCancel={() => {}} onConfirm={() => {}} />);

describe("DeleteArtworkView", () => {
  it("asks first: a plain Delete button, then an explicit permanent confirmation", () => {
    expect(view()).toContain("Delete artwork");
    const confirm = view({ confirming: true });
    expect(confirm).toContain("cannot be undone");
    expect(confirm).toContain(">Delete permanently<");
  });

  it("blocks a second click while deleting", () => {
    const html = view({ confirming: true, busy: true });
    expect(html).toMatch(/<button[^>]*\sdisabled=""[^>]*>Deleting…/);
  });

  it("explains a refusal", () => {
    expect(view({ confirming: true, error: "This artwork has orders, so it cannot be deleted." })).toContain("has orders");
    expect(deleteErrorMessage(new Error("This artwork has orders"))).toBe("This artwork has orders");
    expect(deleteErrorMessage(null)).toBe("Couldn't delete the artwork. Try again.");
  });
});
