// @ts-expect-error Next ships this compiled copy (the one that reads middleware matchers) without type declarations
import { pathToRegexp } from "next/dist/compiled/path-to-regexp";
import { describe, expect, it, vi } from "vitest";

vi.mock("@supabase/ssr", () => ({ createServerClient: () => ({ auth: { getClaims: async () => ({}) } }) }));

import { config } from "./middleware";

const runsOn = (path: string) => pathToRegexp(config.matcher as string).test(path);

describe("middleware matcher", () => {
  it("covers the API, so the session is refreshed and CORS answered", () => {
    for (const path of ["/api/health", "/api/site/music", "/api/admin/config", "/api/admin/music/3f2b8c1e", "/api/uploads/image"]) expect(runsOn(path)).toBe(true);
  });

  it("leaves the admin music upload alone: middleware keeps only 10 MB of a body, and raising that for every /api request would let anyone make the gateway buffer 130 MB", () => {
    expect(runsOn("/api/admin/music")).toBe(false);
  });
});
