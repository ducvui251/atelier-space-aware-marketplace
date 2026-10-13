import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { UserQuickBody } from "./user-quick-view";
import type { AdminUserRow } from "./user-rows";

beforeEach(() => vi.stubGlobal("React", React));

const customer: AdminUserRow = { id: "u-1", authUserId: "a-1", fullName: "Vui Vu", email: "vui@example.org", role: "buyer", createdAt: "2026-09-16 07:22:27+00", status: "active", orderCount: 4, totalSpent: 15980 };
const artist: AdminUserRow = { id: "u-2", authUserId: "a-2", fullName: "Maria Wood", email: "maria@example.org", role: "artist", createdAt: "2026-09-10 10:00:00+00", status: "verified", artistId: "ar-1", verificationStatus: "verified", artworkCount: 24 };

describe("UserQuickBody", () => {
  it("shows a customer's basics with Lock profile and View detail side by side", () => {
    const html = renderToStaticMarkup(<UserQuickBody user={customer} onChanged={() => {}} />);
    for (const text of ["Vui Vu", "vui@example.org", "Customer", "Sep 16, 2026", "4", "$15,980", ">active<"]) expect(html).toContain(text);
    expect(html).toContain(">Lock profile<");
    expect(html).toMatch(/<a[^>]*href="\/admin\/users\/u-1"[^>]*>View detail<\/a>/);
    expect(html.indexOf("Lock profile")).toBeLessThan(html.indexOf("View detail"));
  });

  it("shows an artist's verification and artwork count", () => {
    const html = renderToStaticMarkup(<UserQuickBody user={artist} onChanged={() => {}} />);
    for (const text of ["Maria Wood", "Artist", "24", ">verified<"]) expect(html).toContain(text);
    expect(html).toMatch(/href="\/admin\/users\/u-2"/);
  });

  it("offers Unlock profile for a suspended account, never Lock", () => {
    const html = renderToStaticMarkup(<UserQuickBody user={{ ...customer, status: "suspended", suspendedAt: "2026-10-01 00:00:00+00" }} onChanged={() => {}} />);
    expect(html).toContain(">Unlock profile<");
    expect(html).not.toContain(">Lock profile<");
    expect(html).toContain(">suspended<");
    expect(html).toContain("Suspended since Oct 1, 2026");
  });
});
