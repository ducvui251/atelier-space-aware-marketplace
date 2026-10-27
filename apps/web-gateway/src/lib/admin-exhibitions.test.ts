import { describe, expect, it } from "vitest";
import { exhibitionActions, exhibitionStatusLabel, filterExhibitions } from "./admin-exhibitions";

describe("exhibitionStatusLabel", () => {
  it("names every status the way the manager does", () => {
    expect(exhibitionStatusLabel("draft")).toBe("Draft");
    expect(exhibitionStatusLabel("artists")).toBe("Open for artists");
    expect(exhibitionStatusLabel("published")).toBe("Published");
    expect(exhibitionStatusLabel("archived")).toBe("Archived");
  });
});

describe("exhibitionActions", () => {
  it("offers Publish until it is live, and Unpublish once it is", () => {
    expect(exhibitionActions("draft")).toEqual([{ label: "Publish", status: "published" }]);
    expect(exhibitionActions("archived")).toEqual([{ label: "Publish", status: "published" }]);
    expect(exhibitionActions("published")).toEqual([{ label: "Unpublish", status: "draft" }]);
    expect(exhibitionActions("artists")).toEqual([{ label: "Publish", status: "published" }, { label: "Unpublish", status: "draft" }]);
  });
});

const items = [
  { id: "1", title: "Autumn Light", slug: "autumn-light", status: "published" },
  { id: "2", title: "Winter Rooms", slug: "winter-rooms", status: "draft" },
  { id: "3", title: "Spring", slug: "spring", status: "published" },
] as never[];

describe("filterExhibitions", () => {
  it("filters by status and by title or address text, case-insensitively", () => {
    expect(filterExhibitions(items, "all", "").map((e) => e.id)).toEqual(["1", "2", "3"]);
    expect(filterExhibitions(items, "published", "").map((e) => e.id)).toEqual(["1", "3"]);
    expect(filterExhibitions(items, "all", "WINTER").map((e) => e.id)).toEqual(["2"]);
    expect(filterExhibitions(items, "published", "light").map((e) => e.id)).toEqual(["1"]);
    expect(filterExhibitions(items, "all", "  autumn-light ").map((e) => e.id)).toEqual(["1"]);
  });
});
