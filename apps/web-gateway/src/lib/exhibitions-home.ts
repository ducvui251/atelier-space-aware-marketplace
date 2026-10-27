/** Where "back" goes from the full-screen exhibition editor: an admin returns to the admin dashboard, an artist to their manager. */
export function exhibitionsHomePath(role: string | undefined): string {
  return role === "admin" ? "/admin/exhibitions" : "/exhibitions/manage";
}
