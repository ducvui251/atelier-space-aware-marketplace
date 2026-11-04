/**
 * URL of the artwork list an exhibition editor offers. An AI exhibition asks for `kind=ai` (only AI works);
 * every other exhibition gets the default list, which leaves AI works out. One place so each editor agrees.
 */
export function exhibitionArtworksUrl(contentKind: "regular" | "ai" | undefined, params: Record<string, string> = {}): string {
  const search = new URLSearchParams(params);
  if (contentKind === "ai") search.set("kind", "ai");
  const query = search.toString();
  return `/api/exhibitions/artworks${query ? `?${query}` : ""}`;
}
