/** An artist may follow other artists, but not their own profile. */
export function isOwnArtistProfile(user: { artistId?: string } | null | undefined, artistId: string): boolean {
  return Boolean(user?.artistId) && user?.artistId === artistId;
}
