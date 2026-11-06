import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const read = (file: string) => readFileSync(join(process.cwd(), "src", file), "utf8");

// The artist's exhibition screens live in the artist workspace (/exhibitions/manage). "Back" and "exit" from them must
// stay there: /exhibitions is the storefront list, which drops the artist out of their workspace.
describe("artist exhibition editors leave to the workspace, not the storefront", () => {
  const files = [
    "components/exhibition-editor/ArtistContributionEditor.tsx",
    "components/exhibitions/ArtistContributionWorkspace.tsx",
    "components/exhibitions/ContributionLoading.tsx",
    "components/exhibition-editor/ExhibitionEditor.tsx",
  ];

  it.each(files)("%s never sends the artist to the storefront list", (file) => {
    const source = read(file);
    expect(source).not.toMatch(/router\.(push|replace)\(\s*["'`]\/exhibitions["'`]\s*\)/);
    expect(source).not.toMatch(/href=["']\/exhibitions["']/);
  });

  it("the contribution editor's back arrow and its loading exit both go to /exhibitions/manage", () => {
    const editor = read("components/exhibition-editor/ArtistContributionEditor.tsx");
    expect(editor).toContain('<Link href="/exhibitions/manage" aria-label="Back to exhibitions"');
    expect(editor).toContain('router.push("/exhibitions/manage")');
    expect(read("components/exhibitions/ContributionLoading.tsx")).toContain('router.push("/exhibitions/manage")');
  });
});
