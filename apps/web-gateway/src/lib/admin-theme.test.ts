import { describe, expect, it } from "vitest";
import { ADMIN_THEME_COOKIE, adminThemeCookie, parseAdminTheme } from "./admin-theme";

describe("admin theme cookie", () => {
  it("is dark unless the cookie says light", () => {
    expect(parseAdminTheme("light")).toBe("light");
    for (const v of ["dark", "", "LIGHT", "neon", undefined, null]) expect(parseAdminTheme(v)).toBe("dark");
  });

  it("writes a site-wide, year-long, same-site cookie the parser reads back", () => {
    for (const theme of ["dark", "light"] as const) {
      const cookie = adminThemeCookie(theme);
      expect(cookie).toMatch(new RegExp(`^${ADMIN_THEME_COOKIE}=${theme}; path=/; max-age=31536000; samesite=lax$`));
      expect(parseAdminTheme(cookie.split(";")[0].split("=")[1])).toBe(theme);
    }
  });
});
