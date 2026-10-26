import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ReviewRow } from "./ReviewRow";

beforeEach(() => vi.stubGlobal("React", React));

const row = (note?: string) => renderToStaticMarkup(<ReviewRow title="Maria Wood" subtitle="Hue · Vietnam" imageUrl="/a.jpg" note={note} onApprove={async () => {}} onReject={async () => {}} />);

describe("ReviewRow", () => {
  it("shows the note under the subtitle when there is one", () => {
    const html = row("Resubmitted: “Fixed it” · Earlier reason: Broken link");
    expect(html).toContain("Resubmitted: “Fixed it” · Earlier reason: Broken link");
    expect(html.indexOf("Hue · Vietnam")).toBeLessThan(html.indexOf("Resubmitted"));
  });

  it("adds nothing when there is no note", () => {
    expect(row()).not.toContain("Resubmitted");
  });
});
