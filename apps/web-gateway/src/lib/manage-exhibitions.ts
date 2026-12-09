import type { Exhibition } from "@atelier/contracts";
import { filterExhibitions, type ExhibitionStatusFilter } from "@/lib/admin-exhibitions";

/** A row of the manage list. `openToJoin` marks a group room the artist is shown but has no part in yet. */
export type ManagedExhibition = Exhibition & { openToJoin?: boolean };

export interface ManageFilters {
  text: string;
  content: "all" | "regular" | "ai";
  status: ExhibitionStatusFilter;
  role: "all" | "hosting" | "joined" | "open";
  sort: "newest" | "oldest" | "title";
}

export const DEFAULT_MANAGE_FILTERS: ManageFilters = { text: "", content: "all", status: "all", role: "all", sort: "newest" };
export const MANAGE_PAGE_SIZE = 12;

const roleOf = (exhibition: ManagedExhibition, artistId?: string) =>
  exhibition.openToJoin ? "open" : exhibition.creatorId === artistId ? "hosting" : "joined";

export function filterManaged(items: ManagedExhibition[], filters: ManageFilters, artistId?: string): ManagedExhibition[] {
  const matches = (filterExhibitions(items, filters.status, filters.text) as ManagedExhibition[]).filter(
    (exhibition) =>
      (filters.content === "all" || (exhibition.contentKind ?? "regular") === filters.content) &&
      (filters.role === "all" || roleOf(exhibition, artistId) === filters.role),
  );
  return matches.sort((a, b) => {
    if (filters.sort === "title") return a.title.localeCompare(b.title);
    const newest = (b.updatedAt ?? "").localeCompare(a.updatedAt ?? "");
    return filters.sort === "newest" ? newest : -newest;
  });
}

export function pageOf<T>(items: T[], page: number): { items: T[]; page: number; totalPages: number } {
  const totalPages = Math.max(1, Math.ceil(items.length / MANAGE_PAGE_SIZE));
  const current = Math.min(page, totalPages);
  return { items: items.slice((current - 1) * MANAGE_PAGE_SIZE, current * MANAGE_PAGE_SIZE), page: current, totalPages };
}
