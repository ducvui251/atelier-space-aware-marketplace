import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const DIALOGS = [
  "components/admin/AdminArtworkModal.tsx",
  "components/admin/ComplaintDetail.tsx",
  "components/admin/ExhibitionDetail.tsx",
  "components/admin/ExhibitionMusicButton.tsx",
  "components/admin/NewExhibition.tsx",
  "components/admin/user-quick-view.tsx",
  "app/admin/orders/page.tsx",
];
const read = (file: string) => readFileSync(join(process.cwd(), "src", file), "utf8");

// The admin runs on the work theme. A Radix dialog mounts in <body> unless it is given a container, which would paint it
// on the paper tokens (a white slab on the ink) and dim the page with cream; the dim must be the ink-based modal-overlay.
describe.each(DIALOGS)("%s opens inside the themed workspace", (file) => {
  const source = read(file);

  it("passes the workspace container to its portal and uses the ink-based dim", () => {
    expect(source).toContain('import { usePortalContainer } from "@/components/ui/portal-container"');
    expect(source).toMatch(/<(DialogPrimitive|Dialog)\.Portal container=\{portalContainer\}>/);
    expect(source).toContain("const portalContainer = usePortalContainer();");
    expect(source).toContain("modal-overlay fixed inset-0 z-50");
    expect(source).not.toContain("bg-foreground/40");
  });

  it("calls the hook above any early return (a hook below one breaks the rules of hooks)", () => {
    const hook = source.indexOf("const portalContainer = usePortalContainer();");
    const earlyReturn = source.search(/^  if \(![\w.]+\) return null;/m);
    if (earlyReturn >= 0) expect(hook).toBeLessThan(earlyReturn);
    expect(hook).toBeGreaterThan(-1);
  });
});
