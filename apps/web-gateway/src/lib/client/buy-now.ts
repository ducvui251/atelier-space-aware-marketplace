/**
 * "Purchase" puts the work in the cart and goes to checkout. Checkout reads the cart from the app's shared state, which only holds
 * the work once the add has finished, so go only after it: otherwise checkout opens on an empty cart. null = go to checkout, else the
 * message to show.
 */
export async function cartBeforeCheckout(inCart: boolean, addToCart: () => Promise<{ success: true } | { error: string }>): Promise<string | null> {
  if (inCart) return null;
  const result = await addToCart();
  return "error" in result ? result.error : null;
}
