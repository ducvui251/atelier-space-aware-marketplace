const AVATAR_FILE_PATTERN = /^[a-f0-9]{64}\.(?:jpg|png|webp|avif)$/i;

/**
 * Profile mutations accept only URLs produced by this Gateway's content-
 * addressed upload path for the authenticated artist. This keeps a caller
 * from attaching an arbitrary public URL after the upload step.
 */
export function isOwnedArtistAvatarUrl(value: string, authUserId: string, supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL): boolean {
  if (!supabaseUrl) return false;

  try {
    const base = new URL(supabaseUrl);
    const candidate = new URL(value);
    if (candidate.origin !== base.origin || candidate.search || candidate.hash) return false;

    const prefix = `/storage/v1/object/public/artwork-images/artist-${authUserId}/`;
    return candidate.pathname.startsWith(prefix) && AVATAR_FILE_PATTERN.test(candidate.pathname.slice(prefix.length));
  } catch {
    return false;
  }
}
