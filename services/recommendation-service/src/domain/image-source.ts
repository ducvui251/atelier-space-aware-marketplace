const REMOTE_HOSTS = ["images.unsplash.com", "openaccess-cdn.clevelandart.org", "images.metmuseum.org"];

/**
 * Where to download an artwork's picture from, or null when it must not be fetched. A stored URL can come from an
 * artist, so only the gateway's own /img files and the image hosts the web app already shows are allowed.
 */
export function imageSource(imageUrl: string, imageBaseUrl: string): string | null {
  if (imageUrl.startsWith("/img/")) {
    const url = new URL(imageUrl, imageBaseUrl);
    return url.pathname.startsWith("/img/") ? url.href : null;
  }
  try {
    const url = new URL(imageUrl);
    const allowed = REMOTE_HOSTS.includes(url.hostname) || url.hostname.endsWith(".supabase.co");
    return url.protocol === "https:" && allowed ? url.href : null;
  } catch {
    return null;
  }
}
