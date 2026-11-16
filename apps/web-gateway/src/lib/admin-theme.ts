/** The admin's light/dark choice. Dark is the work theme (flat-ink glass); light is the paper look the admin had before. */
export type AdminTheme = "dark" | "light";

export const ADMIN_THEME_COOKIE = "admin-theme";

/** Anything but "light" is dark, so a missing or tampered cookie lands on the default. */
export const parseAdminTheme = (value: string | undefined | null): AdminTheme => (value === "light" ? "light" : "dark");

/** A cookie, not localStorage, so the server renders the right theme on the first paint with no flash. */
export const adminThemeCookie = (theme: AdminTheme) => `${ADMIN_THEME_COOKIE}=${theme}; path=/; max-age=31536000; samesite=lax`;
