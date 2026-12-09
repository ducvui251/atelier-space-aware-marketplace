import { isGroupExhibition, type Exhibition } from "@atelier/contracts";

export interface ExhibitionSections<T> { curated: T[]; group: T[] }

/** The public page's two tabs, each split into curated and group rooms. An AI room only ever appears under the AI tab. */
export function sectionExhibitions<T extends Pick<Exhibition, "type" | "contentKind">>(items: T[]): { regular: ExhibitionSections<T>; ai: ExhibitionSections<T> } {
  const result = { regular: { curated: [] as T[], group: [] as T[] }, ai: { curated: [] as T[], group: [] as T[] } };
  for (const item of items) result[item.contentKind === "ai" ? "ai" : "regular"][isGroupExhibition(item.type) ? "group" : "curated"].push(item);
  return result;
}
