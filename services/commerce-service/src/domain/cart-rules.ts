export function getCart(cartsByUser: Readonly<Record<string, readonly string[]>>, userId: string): string[] { return [...(cartsByUser[userId] ?? [])]; }
export function addToCart(cartsByUser: Readonly<Record<string, readonly string[]>>, userId: string, artworkId: string): string[] {
  const cart = getCart(cartsByUser, userId);
  return cart.includes(artworkId) ? cart : [...cart, artworkId];
}
export function removeFromCart(cartsByUser: Readonly<Record<string, readonly string[]>>, userId: string, artworkId: string): string[] { return getCart(cartsByUser, userId).filter((id) => id !== artworkId); }

/** Why an artwork cannot go into a cart, or null. A reserved one may: the reservation can lapse, and checkout re-checks. */
export function cartRefusal(artwork: { availability: string; verificationStatus: string } | undefined): string | null {
  if (!artwork || artwork.verificationStatus !== "verified") return "This artwork is not available for purchase";
  return artwork.availability === "sold" ? "This artwork is already sold" : null;
}
