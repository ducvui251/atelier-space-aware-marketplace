import { redirect } from "next/navigation";

/** Artist management moved into Users (tab Artists); old links such as /admin/artists?status=pending keep working. */
export default async function AdminArtistsRedirect({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  const { status } = await searchParams;
  redirect(`/admin/users?role=artist${status ? `&status=${encodeURIComponent(status)}` : ""}`);
}
