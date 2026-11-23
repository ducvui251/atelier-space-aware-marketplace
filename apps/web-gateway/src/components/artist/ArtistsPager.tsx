"use client";

import { useRouter } from "next/navigation";
import { Pagination } from "@/components/ui/pagination";

/** Page links for /artists: the page number lives in the URL (?page=N), so a page can be reloaded and shared. */
export function ArtistsPager({ currentPage, totalPages }: { currentPage: number; totalPages: number }) {
  const router = useRouter();
  return (
    <Pagination
      label="Artist pages"
      currentPage={currentPage}
      totalPages={totalPages}
      onPageChange={(page) => router.push(page === 1 ? "/artists" : `/artists?page=${page}`)}
    />
  );
}
