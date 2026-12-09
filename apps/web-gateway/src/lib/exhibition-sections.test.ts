import { describe, expect, it } from "vitest";
import { sectionExhibitions } from "./exhibition-sections";

const room = (id: string, type: string, contentKind?: "ai") => ({ id, type, contentKind }) as never;

describe("sectionExhibitions", () => {
  const sections = sectionExhibitions([
    room("curated", "individual"),
    room("public-group", "public"),
    room("private-group", "private"),
    room("ai-curated", "individual", "ai"),
    room("ai-group", "public", "ai"),
  ]);
  const ids = (list: { id: string }[]) => list.map((item) => item.id);

  it("keeps regular and AI rooms in separate tabs", () => {
    expect(ids(sections.regular.curated)).toEqual(["curated"]);
    expect(ids(sections.ai.curated)).toEqual(["ai-curated"]);
  });
  it("counts both kinds of group room as group, in either tab", () => {
    expect(ids(sections.regular.group)).toEqual(["public-group", "private-group"]);
    expect(ids(sections.ai.group)).toEqual(["ai-group"]);
  });
  it("treats a room with no type as curated and no content kind as regular", () => {
    expect(ids(sectionExhibitions([room("plain", undefined as never)]).regular.curated)).toEqual(["plain"]);
  });
});
