export const ARTIST_AVATAR_UPLOAD_PATH = "/api/uploads/image";
export const ARTIST_PROFILE_UPDATE_PATH = "/api/artist/profile";

export interface AvatarFileMetadata {
  type: string;
  size: number;
}

export function validateArtistAvatarFile(
  file: AvatarFileMetadata,
  allowedMimeTypes: readonly string[],
  maxBytes: number,
): string | null {
  if (!allowedMimeTypes.includes(file.type)) {
    return `Unsupported image type '${file.type}'. Allowed: ${allowedMimeTypes.join(", ")}`;
  }

  if (file.size === 0 || file.size > maxBytes) {
    return `Image must be between 1 and ${maxBytes} bytes`;
  }

  return null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function stringValue(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value : null;
}

export function responseErrorMessage(body: unknown, fallback: string): string {
  return (isRecord(body) && stringValue(body.error)) || fallback;
}

export function responseImageUrl(body: unknown): string | null {
  if (!isRecord(body)) return null;

  const artistProfile = isRecord(body.artistProfile) ? body.artistProfile : null;
  const artist = isRecord(body.artist) ? body.artist : null;
  const profile = isRecord(body.profile) ? body.profile : null;

  return (
    stringValue(body.url) ??
    stringValue(body.imageUrl) ??
    stringValue(body.image_url) ??
    stringValue(artist?.imageUrl) ??
    stringValue(artist?.image_url) ??
    stringValue(artistProfile?.imageUrl) ??
    stringValue(artistProfile?.image_url) ??
    stringValue(profile?.imageUrl) ??
    stringValue(profile?.image_url)
  );
}
