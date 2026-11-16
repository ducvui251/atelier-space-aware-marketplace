import { cookies } from "next/headers";
import { ArtistShell } from "@/components/artist/ArtistShell";
import { ADMIN_THEME_COOKIE, parseAdminTheme } from "@/lib/admin-theme";

// The artist workspace shares the admin's light/dark preference (one cookie), read here so the first paint has no flash.
export default async function ArtistLayout({ children }: { children: React.ReactNode }) {
  const theme = parseAdminTheme((await cookies()).get(ADMIN_THEME_COOKIE)?.value);
  return <ArtistShell initialTheme={theme}>{children}</ArtistShell>;
}
