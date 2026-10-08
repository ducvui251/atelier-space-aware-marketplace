import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative, sep } from "node:path";
import { describe, expect, it } from "vitest";

function pageDirs(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return pageDirs(path);
    return entry.name === "page.tsx" ? [dir] : [];
  });
}

const FORCE_DYNAMIC = /export\s+const\s+dynamic\s*=\s*["']force-dynamic["']/;
const USE_CLIENT = /^\s*["']use client["']/;
const isForceDynamicServerPage = (source: string) => FORCE_DYNAMIC.test(source) && !USE_CLIENT.test(source);

// Pages (relative to src/app) that deliberately render under a parent's loading.tsx. Keep empty: use a
// route group such as (index) to scope a list page's loading.tsx to that route only.
const INHERITS_PARENT_LOADING = new Set<string>([]);

const rel = (dir: string) => relative(__dirname, dir).split(sep).join("/") || ".";

describe("loading coverage", () => {
  it("detects force-dynamic server pages regardless of quote style and spacing", () => {
    expect(isForceDynamicServerPage('export const dynamic = "force-dynamic";')).toBe(true);
    expect(isForceDynamicServerPage("export  const dynamic='force-dynamic'")).toBe(true);
    expect(isForceDynamicServerPage('"use client";' + ' export const dynamic = "force-dynamic";')).toBe(false);
    expect(isForceDynamicServerPage('export const dynamic = "auto";')).toBe(false);
  });

  it("every force-dynamic server page has its own loading.tsx", () => {
    const missing = pageDirs(__dirname)
      .filter((dir) => {
        return isForceDynamicServerPage(readFileSync(join(dir, "page.tsx"), "utf8"));
      })
      .filter((dir) => !existsSync(join(dir, "loading.tsx")))
      .map(rel);

    expect(missing, `Missing loading.tsx in: ${missing.join(", ")}`).toEqual([]);
  });

  it("there is no root loading.tsx (it would be inherited by every route without its own)", () => {
    expect(existsSync(join(__dirname, "loading.tsx"))).toBe(false);
  });

  it("no loading.tsx sits above a page it does not belong to", () => {
    const offenders = pageDirs(__dirname).flatMap((pageDir) => {
      if (INHERITS_PARENT_LOADING.has(rel(pageDir))) return [];
      const boundaries: string[] = [];
      for (let dir = dirname(pageDir); dir.length >= __dirname.length; dir = dirname(dir)) {
        if (existsSync(join(dir, "loading.tsx"))) boundaries.push(rel(dir));
      }
      return boundaries.map((b) => `${rel(pageDir)} (under ${b}/loading.tsx)`);
    });

    // Next prefetches a route only down to the first segment (from the root) that has a loading.tsx,
    // so a loading.tsx above a nested page shows its own skeleton first when navigating there from elsewhere.
    expect(offenders, `A loading.tsx above a page makes Next show it first on cross-page navigation: ${offenders.join(", ")}`).toEqual([]);
  });
});
