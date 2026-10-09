import { existsSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { STAGE_ROOMS, roomIndexForPath } from "@/lib/stage/stage-rooms";

// "/" -> (home); "/artworks" -> artworks/(index): the (index) group scopes loading.tsx to the list page only
// ("/rooms" has no sub-routes, so its loading.tsx sits in rooms/).
const loadingFile = (route: string) =>
  join(__dirname, ...(route === "/" ? ["(home)"] : route === "/rooms" ? ["rooms"] : [route.slice(1), "(index)"]), "loading.tsx");

const missingLoading = (routes: string[], exists: (file: string) => boolean) =>
  routes.filter((route) => !exists(loadingFile(route)));

describe("stage coverage", () => {
  it("missingLoading names the routes whose loading.tsx is absent", () => {
    const fake = (file: string) => !file.includes("artists");
    expect(missingLoading(["/", "/artworks", "/artists"], fake)).toEqual(["/artists"]);
  });

  it("every stage room has its own loading.tsx", () => {
    const missing = missingLoading(STAGE_ROOMS.map((r) => r.route), existsSync);
    expect(missing, `Missing loading.tsx for stage routes: ${missing.join(", ")}`).toEqual([]);
  });

  it("each CTA leads to a stage route; only the exhibitions room's is the door (null)", () => {
    const offenders = STAGE_ROOMS.filter((r) => {
      const door = r.id === "exhibitions";
      return door ? r.cta.href !== null : r.cta.href === null || roomIndexForPath(r.cta.href) === null;
    }).map((r) => `${r.route} -> ${r.cta.href}`);
    expect(offenders, `Bad CTA targets: ${offenders.join(", ")}`).toEqual([]);
  });
});
