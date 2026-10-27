import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AdminStats } from "@atelier/contracts";
import { AttentionQueue } from "./AttentionQueue";

beforeEach(() => vi.stubGlobal("React", React));

const now = new Date("2026-10-27T10:00:00Z");
const queues: NonNullable<AdminStats["queues"]> = {
  artworks: { pending: 9, oldestAt: "2026-10-25T10:00:00Z" },
  artists: { pending: 0, oldestAt: null },
  complaints: { pending: 3, oldestAt: "2026-10-27T05:00:00Z" },
};
const view = (q = queues) => renderToStaticMarkup(<AttentionQueue queues={q} now={now} />);

describe("AttentionQueue", () => {
  it("puts the item that has waited longest first and names how long", () => {
    const html = view();
    expect(html.indexOf("9 artworks")).toBeLessThan(html.indexOf("3 complaints"));
    expect(html).toContain("oldest 2 days");
    expect(html).toContain("oldest 5 hours");
  });

  it("sends each row to the page where it is dealt with", () => {
    const html = view();
    expect(html).toContain('href="/admin/artworks/pending"');
    expect(html).toContain('href="/admin/complaints"');
  });

  it("names each action for screen readers and keeps the waiting time on small screens", () => {
    const html = view();
    expect(html).toContain('aria-label="Review artworks"');
    expect(html).toContain('aria-label="Resolve complaints"');
    expect(html).not.toContain("hidden sm:inline");
  });

  it("puts an empty queue last as all clear, with no action to take", () => {
    const html = view();
    expect(html.indexOf("0 artist applications")).toBeGreaterThan(html.indexOf("3 complaints"));
    expect(html).toContain("all clear");
    expect(html).not.toContain("/admin/artists/pending");
  });

  it("uses singular wording for one item and copes with a missing date", () => {
    const html = view({ ...queues, complaints: { pending: 1, oldestAt: null } });
    expect(html).toContain("1 complaint<");
    expect(html).not.toContain("oldest null");
  });
});
