import { cookies } from "next/headers";
import { AdminShell } from "@/components/admin/AdminShell";
import { ADMIN_THEME_COOKIE, parseAdminTheme } from "@/lib/admin-theme";

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const theme = parseAdminTheme((await cookies()).get(ADMIN_THEME_COOKIE)?.value);
  return <AdminShell initialTheme={theme}>{children}</AdminShell>;
}
