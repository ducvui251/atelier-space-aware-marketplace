import type { ExploreStatus } from "@atelier/contracts";
import { getExploreStatus } from "@/lib/gateway/clients/explore.client";

export type ExhibitionRef = { slug: string; title: string };

const TIMEOUT_MS = 2000;

/**
 * Which published exhibitions each of these artworks hangs in, for the artist's listings table. Reuses the Explore status
 * (published, non-private rooms, premade model rooms included). Decorative, so it never fails the list: any problem or a
 * slow answer returns undefined and the table shows "unknown" instead of "not placed".
 */
export async function exhibitionsByArtwork(
  ids: string[],
  lookup: (ids: string[]) => Promise<ExploreStatus[]> = getExploreStatus,
  timeoutMs: number = TIMEOUT_MS,
): Promise<Record<string, ExhibitionRef[]> | undefined> {
  if (ids.length === 0) return {};
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const items = await Promise.race([lookup(ids), new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error("timeout")), timeoutMs); })]);
    return Object.fromEntries(ids.map((id) => {
      const item = items.find((entry) => entry.artworkId === id);
      const refs = item?.exhibitions ?? (item?.exhibition ? [item.exhibition] : []); // `exhibitions` is optional in the contract
      return [id, refs.map(({ slug, title }) => ({ slug, title }))];
    }));
  } catch {
    return undefined;
  } finally {
    clearTimeout(timer);
  }
}
