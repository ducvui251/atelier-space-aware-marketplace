/** Where "back" goes from the full-screen exhibition editor: an admin returns to the admin dashboard, an artist to their manager. */
export function exhibitionsHomePath(role: string | undefined): string {
  return role === "admin" ? "/admin/exhibitions" : "/exhibitions/manage";
}

/** The storefront manager is for artists; an admin manages exhibitions inside the dashboard, so they are sent there. */
export function managerRedirectFor(role: string | undefined): string | null {
  return role === "admin" ? "/admin/exhibitions" : null;
}
