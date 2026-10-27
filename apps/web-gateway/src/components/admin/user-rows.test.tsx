import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { UserRowCard, userKeyFigure, userStatusVariant, type AdminUserRow } from "./user-rows";

beforeEach(() => vi.stubGlobal("React", React));

const customer: AdminUserRow = { id: "u-1", authUserId: "a-1", fullName: "Vui Vu", email: "vui@example.org", role: "buyer", createdAt: "2026-09-16 07:22:27+00", status: "active", orderCount: 4, totalSpent: 15980 };
const artist: AdminUserRow = { id: "u-2", authUserId: "a-2", fullName: "Maria Wood", email: "maria@example.org", role: "artist", createdAt: "2026-09-10 10:00:00+00", status: "suspended", artistId: "ar-1", verificationStatus: "verified", artworkCount: 1 };

describe("userStatusVariant", () => {
  it("maps statuses to badge tones", () => {
    expect(userStatusVariant("suspended")).toBe("destructive");
    expect(userStatusVariant("rejected")).toBe("destructive");
    expect(userStatusVariant("pending")).toBe("warning");
    expect(userStatusVariant("verified")).toBe("success");
    expect(userStatusVariant("active")).toBe("success");
    expect(userStatusVariant("anything-else")).toBe("neutral");
  });
});

describe("userKeyFigure", () => {
  it("shows orders and spend for a customer, with a singular form and a zero", () => {
    expect(userKeyFigure(customer)).toBe("4 orders · $15,980");
    expect(userKeyFigure({ ...customer, orderCount: 1, totalSpent: 100 })).toBe("1 order · $100");
    expect(userKeyFigure({ ...customer, orderCount: undefined, totalSpent: undefined })).toBe("0 orders · $0");
  });

  it("shows the artwork count for an artist, 0 when unknown", () => {
    expect(userKeyFigure(artist)).toBe("1 artwork");
    expect(userKeyFigure({ ...artist, artworkCount: 24 })).toBe("24 artworks");
    expect(userKeyFigure({ ...artist, artworkCount: undefined })).toBe("0 artworks");
  });
});

describe("UserRowCard", () => {
  it("flags a suspended artist who has written to the admin, and nobody else", () => {
    const suspended = { ...artist, status: "suspended", suspendedAt: "2026-10-01 00:00:00+00" };
    expect(renderToStaticMarkup(<UserRowCard user={{ ...suspended, reportedAt: "2026-10-02 00:00:00+00" }} onSelect={() => {}} />)).toContain(">Reported<");
    expect(renderToStaticMarkup(<UserRowCard user={suspended} onSelect={() => {}} />)).not.toContain("Reported");
    expect(renderToStaticMarkup(<UserRowCard user={{ ...artist, reportedAt: "2026-10-02 00:00:00+00" }} onSelect={() => {}} />)).not.toContain("Reported");
  });

  it("is a button (it opens the quick view) with name, email, key figure and status", () => {
    const html = renderToStaticMarkup(<UserRowCard user={customer} onSelect={() => {}} />);
    expect(html).toMatch(/^<button type="button"/);
    expect(html).not.toContain("href=");
    expect(html).toContain("Vui Vu");
    expect(html).toContain("vui@example.org");
    expect(html).toContain("4 orders · $15,980");
    expect(html).toContain(">active<");
  });

  it("shows a suspended artist as suspended, not by its verification status", () => {
    const html = renderToStaticMarkup(<UserRowCard user={artist} onSelect={() => {}} />);
    expect(html).toContain(">suspended<");
    expect(html).not.toContain(">verified<");
  });
});
