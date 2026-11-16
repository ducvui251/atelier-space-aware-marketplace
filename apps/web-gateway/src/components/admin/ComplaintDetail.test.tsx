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
  it("a return request is headed Return requested; an ordinary report is not", () => {
    expect(html({ ...detail, complaint: { ...detail.complaint, kind: "return" } })).toContain("Return requested");
    expect(html(detail)).not.toContain("Return requested");
  });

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

describe("ComplaintDetailBody for an AI-label dispute", () => {
  const dispute: ComplaintDetailData = {
    complaint: { id: "c2", artworkId: "w2", reporterId: "auth-u-art", reason: "Oil on canvas, <i>three weeks</i>", status: "open", kind: "ai_flag_dispute", aiScore: 0.91, aiModel: "Organika/sdxl-detector", createdAt: "2026-10-21T10:00:00Z" },
    reporter: person("u-art", "Maria Wood", "artist"),
    buyer: null,
    order: null,
    artwork: { id: "w2", title: "Dawn", imageUrl: "/d.jpg", artistId: "ar1", creationMethod: "human", aiMetadataHit: false, aiScore: 0.91, aiModel: "Organika/sdxl-detector", aiDetectionStatus: "disputed" },
    artist: { id: "ar1", displayName: "Maria Wood", account: person("u-art", "Maria Wood", "artist") },
    unavailable: [],
  };

  it("is headed as a disputed AI label and shows the artist's statement as plain text", () => {
    const out = html(dispute);
    expect(out).toContain("AI label disputed");
    expect(out).toContain("The artist&#x27;s statement");
    expect(out).toContain("Oil on canvas, &lt;i&gt;three weeks&lt;/i&gt;");
    expect(out).not.toContain("<i>three weeks</i>");
  });

  it("puts what the system found next to the claim", () => {
    const out = html(dispute);
    for (const text of ["What the system found", "91% likely AI-generated (Organika/sdxl-detector)", "None found", "disputed"]) expect(out).toContain(text);
  });

  it("says when the file carried a generator's marker, and when it was never scanned", () => {
    expect(html({ ...dispute, artwork: { ...dispute.artwork!, aiMetadataHit: true } })).toContain("the file says it was made by an AI tool");
    expect(html({ ...dispute, complaint: { ...dispute.complaint, aiScore: undefined, aiModel: undefined }, artwork: { ...dispute.artwork!, aiScore: undefined, aiModel: undefined } })).toContain("Not scanned");
  });

  it("does not add the AI card to an ordinary complaint", () => {
    expect(html(detail)).not.toContain("What the system found");
  });
});
