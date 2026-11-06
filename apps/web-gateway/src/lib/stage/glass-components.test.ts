import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// The stage pages' components on the glass (plan Task 3). The glass re-maps tokens in its own scope only, so paper
// pages stay pixel-identical as long as every colour a component uses resolves to the same value on paper.
const src = (path: string) => readFileSync(join(process.cwd(), "src", path), "utf8");
const css = src("app/globals.css").replace(/\/\*[\s\S]*?\*\//g, "");
const root = /(^|\n):root \{([^}]*)\}/.exec(css)![2];
const glass = /:is\(\[data-stage="hero"\], \[data-stage="sheet"\]\) :is\(\.stage-sheet, \.stage-footer\),\s*\[data-stage="sheet"\] > header \{([^}]*)\}/.exec(css)![1];
const decls = (name: string) => [...css.matchAll(new RegExp(`${name}\\s*:\\s*([^;]+);`, "g"))].map((m) => m[1].trim());

describe("picture and inverse roles: the same colours on paper, readable on the glass", () => {
  it("on paper each role is the token the components used before (resolved once at :root)", () => {
    for (const [role, was] of [["--ink", "--foreground"], ["--on-image", "--surface"], ["--danger-on-image", "--destructive"], ["--inverse", "--background"], ["--selection", "--accent-soft"]])
      expect(root).toContain(`${role}: var(${was});`);
    for (const role of ["ink", "on-image", "danger-on-image", "inverse"]) expect(css).toContain(`--color-${role}: var(--${role});`);
    expect(css).toMatch(/::selection \{\s*background-color: var\(--selection\);\s*color: var\(--foreground\);/);
  });

  it("pictures keep dark scrims, white text and the red saved heart everywhere: the picture roles are never re-mapped", () => {
    expect(decls("--ink")).toEqual(["var(--foreground)"]);
    expect(decls("--on-image")).toEqual(["var(--surface)"]);
    expect(decls("--danger-on-image")).toEqual(["var(--destructive)"]);
  });

  it("the glass re-maps the inverse ink, the selection, the success/warning family and errors (and nothing else declares them)", () => {
    const remaps = {
      "--inverse": "var(--glass-ink)",
      "--selection": "var(--primary)",
      "--success-foreground": "var(--glass-success)",
      "--success-soft": "var(--glass-success-soft)",
      "--warning-foreground": "var(--glass-warning)",
      "--warning-soft": "var(--glass-warning-soft)",
      // paper red is 1.9:1 on the glass and GLASS has no red: errors read in the gated warning inks
      "--destructive": "var(--glass-warning)",
      "--destructive-foreground": "var(--glass-warning)",
      "--destructive-soft": "var(--glass-warning-soft)",
    };
    for (const [token, value] of Object.entries(remaps)) {
      expect(glass).toContain(`${token}: ${value};`);
      // :root and the glass; the work theme (artist workspace, flat ink) is the one deliberate third scope
      expect(decls(token)).toHaveLength(3);
    }
  });

  it("a highlight inside a highlight is not painted twice on the glass (No image placeholders)", () => {
    expect(css).toMatch(/:is\(\[data-stage="hero"\], \[data-stage="sheet"\]\) \.stage-sheet \.bg-muted \.bg-muted \{\s*background-color: transparent;\s*\}/);
  });

  it("a live stage wrapper is dark ink under its photo: the frame before a tab page's photo mounts never shows the paper", () => {
    expect(css).toMatch(/(^|\n):is\(\[data-stage="hero"\], \[data-stage="sheet"\]\) \{\s*background-color: var\(--glass-ink\);\s*\}/);
  });

  it("a native select's open list is dark ink under the glass text (the browser paints it on white otherwise)", () => {
    expect(css).toMatch(/:is\(\[data-stage="hero"\], \[data-stage="sheet"\]\) :is\(\.stage-sheet, \.stage-footer\) option \{\s*background-color: var\(--glass-ink\);\s*\}/);
  });
});

// Every file the four stage pages render (pages, loading skeletons and their imports), as audited in Task 3.
const STAGE_FILES = [
  "app/(home)/page.tsx",
  "app/(home)/loading.tsx",
  "app/artworks/(index)/page.tsx",
  "app/artworks/(index)/loading.tsx",
  "app/artists/(index)/page.tsx",
  "app/artists/(index)/loading.tsx",
  "app/exhibitions/(index)/page.tsx",
  "app/exhibitions/(index)/loading.tsx",
  "components/home/StyleTiles.tsx",
  "components/home/SpaceTeaser.tsx",
  "components/collection/CollectionCard.tsx",
  "components/artwork/ArtworkCard.tsx",
  "components/artwork/ArtworkGrid.tsx",
  "components/artwork/ArtworkImage.tsx",
  "components/artwork/PriceDisplay.tsx",
  "components/artwork/SaveButton.tsx",
  "components/artist/ArtistCard.tsx",
  "components/exhibitions/ExhibitionCard.tsx",
  "components/discovery/DualViewToggle.tsx",
  "components/discovery/FilterableArtworks.tsx",
  "components/discovery/SearchInput.tsx",
  "components/layout/Section.tsx",
  "components/layout/SectionHeader.tsx",
  "components/layout/PageContainer.tsx",
  "components/layout/Grid.tsx",
  "components/layout/Footer.tsx",
  "components/layout/Header.tsx",
  "components/layout/AccountMenu.tsx",
  "components/layout/AdminNotificationsMenu.tsx",
  "components/layout/SiteChrome.tsx",
  "components/home/Hero.tsx", // data-stage-hide: shown only when the stage is off (paper), linted all the same
  "components/ui/page-skeleton.tsx",
  "components/ui/badge.tsx",
  "components/ui/button.tsx",
  "components/ui/empty-state.tsx",
  "components/ui/filter-select.tsx",
  "components/ui/input.tsx",
  "components/ui/skeleton.tsx",
];

// The customer pages that sit on the glass over their group's photo (glassPageBackdrop, plan Task 2) and the components
// only they render. Left out: ArtworkArViewer (its QR code needs its white quiet zone) and ArtworkArQrModal (a portal, on paper).
const CUSTOMER_FILES = [
  "app/artworks/[id]/page.tsx",
  "app/artworks/[id]/loading.tsx",
  "app/collections/[slug]/page.tsx",
  "app/collections/[slug]/loading.tsx",
  "app/artists/[id]/page.tsx",
  "app/artists/[id]/loading.tsx",
  "app/cart/page.tsx",
  "app/checkout/page.tsx",
  "app/checkout/success/page.tsx",
  "app/orders/page.tsx",
  "app/saved/page.tsx",
  "app/account/page.tsx",
  "app/login/page.tsx",
  "app/signup/page.tsx",
  "app/forgot-password/page.tsx",
  "components/artwork/ArtworkDetailClient.tsx",
  "components/artwork/VerificationBadge.tsx",
  "components/artwork/ExploreSwitch.tsx",
  "components/artist/FollowButton.tsx",
  "components/auth/LoginForm.tsx",
  "components/auth/SignupForm.tsx",
  "components/auth/ForgotPasswordForm.tsx",
  "components/auth/RequireRole.tsx",
  "components/account/AccountForm.tsx",
  "components/account/ChangePasswordForm.tsx",
  "components/saved/SavedView.tsx",
  "components/orders/TrackingPanel.tsx",
  "components/discovery/RecommendationSection.tsx",
];

const INVERSE_INK = /\b(text-background|text-surface|(from|via|to)-foreground|bg-surface\/\d+)\b/;
const LIGHT_ONLY = /\b(bg|text|border|from|via|to)-(white|black|(gray|slate|zinc|neutral|stone)-\d+)\b|\[#[0-9a-f]{3,8}\]/i;

describe("stage page components", () => {
  it("never use paper tokens as ink (they turn transparent or cream on the glass) nor hard-coded light-only colours", () => {
    for (const file of STAGE_FILES) {
      const text = src(file);
      expect(text, file).not.toMatch(INVERSE_INK);
      expect(text, file).not.toMatch(LIGHT_ONLY);
    }
  });

  it("customer pages: the same, and no marks the glass hides (oxblood 1.3:1, the 16% border, a transparent knob)", () => {
    const HIDDEN = /\b(bg-background|(text|border|fill|stroke)-primary|(text|fill|stroke)-border(-strong)?)(?![\w-])/;
    for (const file of CUSTOMER_FILES) {
      const text = src(file);
      expect(text, file).not.toMatch(INVERSE_INK);
      expect(text, file).not.toMatch(LIGHT_ONLY);
      expect(text, file).not.toMatch(HIDDEN);
    }
  });

  it("customer pages: a textarea's hint uses the gated placeholder ink like Input (the 50% default is 3.8:1 on the glass)", () => {
    const hinted = CUSTOMER_FILES.flatMap((file) => [...src(file).matchAll(/<textarea[\s\S]*?\/>/g)].map((m) => [file, m[0]]).filter(([, tag]) => tag.includes("placeholder=")));
    expect(hinted.length).toBeGreaterThan(0);
    for (const [file, tag] of hinted) expect(tag, file).toContain("placeholder:text-subdued");
  });

  it("use the picture and inverse roles with the alphas they had", () => {
    const uses: [string, string[]][] = [
      ["components/collection/CollectionCard.tsx", ["from-ink/70 via-ink/10", 'p-5 text-on-image"', "eyebrow text-on-image/70", "text-h3 text-on-image", "size-4 text-on-image/80", "text-body-sm text-on-image/80"]],
      ["components/home/SpaceTeaser.tsx", ["from-ink/75 via-ink/50", "eyebrow text-on-image/80", "text-h1 text-on-image", "text-body text-on-image/85"]],
      ["components/artwork/SaveButton.tsx", ["rounded-full bg-on-image/80 shadow-xs", '"text-danger-on-image opacity-100"', '"text-ink opacity-0 hover:bg-on-image ']], // a white chip on the picture, never glass
      ["app/collections/[slug]/page.tsx", ["from-ink/60 via-ink/10"]],
      ["components/artwork/ArtworkCard.tsx", ["bg-foreground/85 px-2.5 py-1 text-metadata font-medium capitalize text-inverse"]],
      ["components/discovery/DualViewToggle.tsx", ['!isRoom ? "bg-foreground text-inverse"', 'isRoom ? "bg-foreground text-inverse"']],
      ["components/home/StyleTiles.tsx", ['"bg-foreground text-inverse"']],
    ];
    for (const [file, snippets] of uses) for (const s of snippets) expect(src(file), file).toContain(s);
  });

  it("reveal glass controls as leaves of their own (components/stage/use-reveal.ts), never inside a revealing row", () => {
    const stagger = 'data-reveal-stagger="" className=';
    expect(src("components/home/StyleTiles.tsx")).toContain(`<div ${stagger}"grid grid-cols-2`);
    expect(src("app/(home)/page.tsx")).toContain(`<div ${stagger}"mt-8 flex flex-col gap-3 sm:flex-row">`); // the Discover buttons
    const artworks = src("app/artworks/(index)/page.tsx");
    expect(artworks).toContain(`<div ${stagger}"flex flex-col gap-2 md:flex-row`); // title row
    expect(artworks).toMatch(new RegExp(`<div ${stagger}"flex items-center gap-3">\\s*<DualViewToggle />`));
    expect(src("components/discovery/FilterableArtworks.tsx")).toContain(`<div ${stagger}"flex flex-col gap-6">`);
    expect(src("components/ui/filter-select.tsx")).toContain(`<div ${stagger}"flex flex-col gap-1.5">`); // label + trigger
  });
});
