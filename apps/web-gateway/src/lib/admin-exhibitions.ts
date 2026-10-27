import type { Exhibition, ExhibitionStatus } from "@atelier/contracts";

export const EXHIBITION_STATUS_FILTERS = ["all", "published", "draft", "artists", "archived"] as const;
export type ExhibitionStatusFilter = (typeof EXHIBITION_STATUS_FILTERS)[number];

export function exhibitionStatusLabel(status: ExhibitionStatus): string {
  if (status === "artists") return "Open for artists";
  return status.charAt(0).toUpperCase() + status.slice(1);
}

/** The publish controls an admin gets for an exhibition in this status (an artists-open one can go either way). */
export function exhibitionActions(status: ExhibitionStatus): { label: string; status: ExhibitionStatus }[] {
  const publish = { label: "Publish", status: "published" as const };
  const unpublish = { label: "Unpublish", status: "draft" as const };
  if (status === "published") return [unpublish];
  if (status === "artists") return [publish, unpublish];
  return [publish];
}

export function filterExhibitions(items: Exhibition[], status: ExhibitionStatusFilter, text: string): Exhibition[] {
  const needle = text.trim().toLowerCase();
  return items.filter((exhibition) => (status === "all" || exhibition.status === status) && (!needle || `${exhibition.title} ${exhibition.slug}`.toLowerCase().includes(needle)));
}
