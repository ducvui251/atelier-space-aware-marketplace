import { expect, it } from "vitest";
import { pickLatestPublished } from "./latest-exhibition";

const ex = (slug: string, updatedAt: string, status: "draft" | "published" | "archived" = "published") => ({ slug, updatedAt, status });

it("no exhibitions: null", () => {
  expect(pickLatestPublished([])).toBeNull();
});

it("ignores anything not published", () => {
  expect(pickLatestPublished([ex("draft", "2026-09-01T00:00:00Z", "draft"), ex("old", "2026-09-02T00:00:00Z", "archived")])).toBeNull();
  expect(pickLatestPublished([ex("newer-draft", "2026-10-01T00:00:00Z", "draft"), ex("live", "2026-01-01T00:00:00Z")])).toBe("live");
});

it("the latest updatedAt wins, wherever it sits in the list", () => {
  expect(pickLatestPublished([ex("a", "2026-03-01T00:00:00Z"), ex("b", "2026-05-01T10:00:00Z"), ex("c", "2026-05-01T09:59:59Z")])).toBe("b");
});

it("a tie on updatedAt goes to the slug that sorts first", () => {
  expect(pickLatestPublished([ex("zeta", "2026-05-01T00:00:00Z"), ex("alpha", "2026-05-01T00:00:00Z"), ex("beta", "2026-04-01T00:00:00Z")])).toBe("alpha");
});
