import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ComplaintDetailBody, type ComplaintDetailData } from "./ComplaintDetail";

beforeEach(() => vi.stubGlobal("React", React));

const person = (id: string, name: string, role: string) => ({ id, authUserId: `auth-${id}`, fullName: name, email: `${name.toLowerCase().replace(/ /g, ".")}@example.org`, role });
const detail: ComplaintDetailData = {
  complaint: { id: "c1", orderId: "order-123", reporterId: "auth-u-rep", reason: "Never arrived <b>x</b>", status: "open", createdAt: "2026-10-20T10:00:00Z", evidenceUrl: "https://example.org/photo.jpg" },
  reporter: person("u-rep", "Reporter One", "buyer"),
  buyer: person("u-buy", "Buyer Name", "buyer"),
  order: { id: "order-123", buyerId: "auth-u-buy", artworkId: "w1", status: "paid", totalAmount: 931, currency: "USD", createdAt: "2026-10-18T10:00:00Z" },
  artwork: { id: "w1", title: "Autumn Landscape", imageUrl: "/a.jpg", artist: "Maria Wood", artistId: "ar1" },
  artist: { id: "ar1", displayName: "Maria Wood", account: person("u-sel", "Maria Wood", "artist") },
  unavailable: [],
};
const html = (d: ComplaintDetailData) => renderToStaticMarkup(<ComplaintDetailBody detail={d} />);

describe("ComplaintDetailBody", () => {
  it("names the reporter, the buyer and the seller artist with email and a link to their profile", () => {
    const out = html(detail);
    for (const text of ["Reporter One", "reporter.one@example.org", "Buyer Name", "Maria Wood", "maria.wood@example.org"]) expect(out).toContain(text);
    expect(out).toMatch(/href="\/admin\/users\/u-rep"/);
    expect(out).toMatch(/href="\/admin\/users\/u-sel"/);
  });

  it("shows the order id, status, total and the artwork it was for, plus the ids", () => {
    const out = html(detail);
    for (const text of ["order-123", "paid", "$931", "Autumn Landscape", "ar1", "u-rep"]) expect(out).toContain(text);
  });

  it("shows the complaint text as plain text (HTML in it is escaped, never run)", () => {
    const out = html(detail);
    expect(out).toContain("Never arrived &lt;b&gt;x&lt;/b&gt;");
    expect(out).not.toContain("<b>x</b>");
  });

  it("links the evidence", () => {
    expect(html(detail)).toMatch(/href="https:\/\/example.org\/photo.jpg"/);
  });

  it("is honest about parts that could not be loaded and copes with an artwork report (no order)", () => {
    const out = html({ ...detail, order: null, buyer: null, unavailable: ["artist"], artist: null, complaint: { ...detail.complaint, orderId: undefined, artworkId: "w1" } });
    expect(out).toContain("couldn&#x27;t be loaded");
    expect(out).not.toContain("Order ");
  });

  it("reads Postgres-style timestamps as real dates", () => {
    const out = html({ ...detail, complaint: { ...detail.complaint, createdAt: "2026-10-20 12:00:00.5+00" } });
    expect(out).toContain("Oct 20, 2026");
    expect(out).not.toContain("Invalid Date");
  });
});
