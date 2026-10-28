import { describe, expect, it } from "vitest";
import { musicScopeFor } from "./page-route";

describe("musicScopeFor", () => {
  it("gives the slug on an exhibition page", () => {
    expect(musicScopeFor("/exhibitions/spring-show")).toEqual({ exhibitionSlug: "spring-show" });
    expect(musicScopeFor("/exhibitions/spring-show/")).toEqual({ exhibitionSlug: "spring-show" });
  });

  it("gives no slug anywhere else, including the list, the editor and contribution pages", () => {
    for (const path of ["/", "/artworks", "/artworks/abc", "/exhibitions", "/exhibitions/manage/123", "/exhibitions/contribute/x", "/admin/config"]) {
      expect(musicScopeFor(path)).toEqual({ exhibitionSlug: null });
    }
  });
});
