import type { ArtworkViewCount } from "@atelier/contracts";

type ViewsData = { items: ArtworkViewCount[]; viewedArtworks: number } | null | undefined;

/**
 * Views for one artwork row. The views feed lists only the most recently viewed artworks, so an artwork missing from a
 * complete list was not viewed (0), while one missing from a capped list is unknown (null).
 */
export function rowViews(views: ViewsData, artworkId: string): number | null {
  if (!views) return null;
  const found = views.items.find((item) => item.artworkId === artworkId);
  if (found) return found.views;
  return views.viewedArtworks > views.items.length ? null : 0;
}

export function viewsDialogDescription(shown: number, total: number): string {
  const noun = (n: number) => `artwork${n === 1 ? "" : "s"}`;
  return total > shown
    ? `Showing the ${shown} most recently viewed of ${total} ${noun(total)} · select one to see when`
    : `${shown} ${noun(shown)} viewed · select one to see when`;
}
