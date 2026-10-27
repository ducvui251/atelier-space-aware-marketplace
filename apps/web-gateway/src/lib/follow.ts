/** An artist may follow other artists, but not their own profile. */
export function isOwnArtistProfile(user: { artistId?: string } | null | undefined, artistId: string): boolean {
  return Boolean(user?.artistId) && user?.artistId === artistId;
}

/** What Saved shows for "Artists you follow": nothing for signed-out visitors, nothing until follows and artists have loaded. */
export function followedSectionState(s: { currentUser: unknown; followsLoaded: boolean; artists: unknown[] | null }): "hidden" | "loading" | "list" {
  if (!s.currentUser) return "hidden";
  return s.followsLoaded && s.artists ? "list" : "loading";
}
