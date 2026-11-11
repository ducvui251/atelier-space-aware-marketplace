import * as React from "react";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { PlatformHealth } from "./dashboard/PlatformHealth";
import { AiGalleryConfigForm } from "./AiGalleryConfigCard";
import { BannerConfigCard } from "./BannerConfigCard";

beforeEach(() => vi.stubGlobal("React", React));
const read = (rel: string) => readFileSync(join(process.cwd(), "src/components/admin", rel), "utf8");
const noop = () => {};

// On the work theme oxblood is 2:1 on the ink and a bg-surface fill is 7% glass: marks must take colours that read.
describe("dashboard marks read on the dark theme", () => {
  it("no dashboard widget paints a chart mark with the oxblood fill (bg-primary)", () => {
    for (const file of readdirSync(join(process.cwd(), "src/components/admin/dashboard")).filter((f) => f.endsWith(".tsx") && !f.endsWith(".test.tsx"))) {
      expect(read(`dashboard/${file}`), file).not.toMatch(/\bbg-primary\b/);
    }
  });

  it("the verification bar and the complaint donut use the badge inks, so a segment matches its badge", () => {
    const html = renderToStaticMarkup(
      <PlatformHealth verification={{ artists: { verified: 1 }, artworks: { pending: 9, verified: 40, rejected: 5 } }} complaints={{ open: 3, resolved: 2, rejected: 1 }} />,
    );
    expect(html).toContain("bg-success-foreground"); // verified
    expect(html).toContain("bg-warning"); // pending
    expect(html).toContain("bg-destructive-foreground"); // rejected
    expect(html).toContain("stroke-warning-foreground"); // open
    expect(html).toContain("stroke-success-foreground"); // resolved
    expect(html).toContain("stroke-destructive-foreground"); // rejected
  });

  it("the revenue tooltip is solid (chart-float) and the top-sellers bar uses the chart bar colour", () => {
    expect(read("dashboard/RevenueCompare.tsx")).toContain("chart-float pointer-events-none absolute");
    expect(read("dashboard/TopSellers.tsx")).toContain('className="chart-bar h-1.5 rounded-full"');
  });
});

describe("the announcement preview shows the colour buyers see", () => {
  it("is the paper oxblood, not the lifted primary of the dark theme", () => {
    const strip = renderToStaticMarkup(<BannerConfigCard banner={{ text: "Hello", enabled: true }} onSaved={noop} />);
    expect(strip).toContain("bg-[#7a3832]");
    expect(strip).not.toMatch(/mt-2 flex min-h-11[^"]*\bbg-primary\b/);
  });
});

describe("config switches stay legible on the dark theme", () => {
  const form = (autoCreate: boolean) => renderToStaticMarkup(
    <AiGalleryConfigForm config={{ autoCreate, templateId: null, defaultTemplateId: "a", templateIds: ["a"] }} busy={false} error={null} message={null} onToggle={noop} onTemplate={noop} onSync={noop} />,
  );
  const banner = (enabled: boolean) => renderToStaticMarkup(<BannerConfigCard banner={{ text: "Hello", enabled }} onSaved={noop} />);

  it.each([
    ["AI gallery", form],
    ["announcement bar", banner],
  ])("%s: ON is a cream track with an ink knob, OFF a dark track with a cream knob, knobs opaque", (_name, render) => {
    const on = render(true);
    expect(on).toContain("bg-foreground");
    expect(on).toContain("translate-x-5 bg-background");
    const off = render(false);
    expect(off).toMatch(/h-7 w-12 rounded-full[^"]*\bbg-muted\b/);
    expect(on).toMatch(/h-7 w-12 rounded-full[^"]*\bbg-foreground\b/);
    expect(off).toMatch(/size-6 rounded-full[^"]*bg-foreground/);
    for (const html of [on, off]) {
      expect(html).not.toMatch(/size-6 rounded-full bg-surface/); // a bg-surface knob is 7% glass
      expect(html).not.toContain("bg-border-strong"); // the old OFF track would outshine the ON one
    }
  });
});

describe("danger-intent buttons show danger before the confirm step", () => {
  const app = (rel: string) => readFileSync(join(process.cwd(), "src", rel), "utf8");
  it.each([
    ["components/admin/OrderActions.tsx", /className="text-destructive-foreground" onClick=\{\(\) => onMode\("confirm-cancel"\)\}>Cancel order/],
    ["components/admin/ReviewActions.tsx", /className="text-destructive-foreground" disabled=\{busy !== null\} onClick=\{onStartReject\}/],
    ["components/admin/MusicConfigCard.tsx", /className="text-destructive-foreground" disabled=\{busy !== null\} onClick=\{\(\) => void remove\(track\.id\)\}/],
    ["components/admin/user-quick-view.tsx", /"flex-1 text-destructive-foreground"/],
    ["app/admin/complaints/page.tsx", /dispute \? undefined : "text-destructive-foreground"/],
  ])("%s", (file, pattern) => {
    expect(app(file)).toMatch(pattern);
  });

  it("the active tab pill on a user page uses the inverse ink, which is the same on paper and on the dark theme", () => {
    const tab = app("app/admin/users/[id]/page.tsx");
    expect(tab).toContain("bg-foreground text-inverse");
    expect(tab).not.toContain("text-background");
  });
});

describe("phone-width layout (375px): no horizontal page scroll", () => {
  const app = (rel: string) => readFileSync(join(process.cwd(), "src", rel), "utf8");
  it("the sale card grid lets its columns shrink (a datetime input would otherwise push the page to 435px)", () => {
    expect(app("components/admin/SaleConfigCard.tsx")).toContain('grid grid-cols-[minmax(0,1fr)] gap-4 sm:grid-cols-3');
  });
  it("a pending-review row wraps its badge under the title instead of overflowing", () => {
    expect(app("app/admin/artworks/pending/page.tsx")).toContain("flex-wrap items-center gap-x-4 gap-y-2");
  });
  it("the complaint resolution note has a minimum width, so it wraps onto its own line rather than collapsing to a sliver", () => {
    expect(app("app/admin/complaints/page.tsx")).toContain('placeholder="Resolution note" className="h-9 min-w-[200px] max-w-xs flex-1"');
  });
});

describe("the config page does not widen on a phone", () => {
  it("its card grid has a shrinkable single column (an auto column grows to the min-content of the AI gallery select and pushed the page to 435px)", () => {
    expect(readFileSync(join(process.cwd(), "src/app/admin/config/page.tsx"), "utf8")).toContain("grid grid-cols-[minmax(0,1fr)] items-start gap-6 xl:grid-cols-2");
  });
});
