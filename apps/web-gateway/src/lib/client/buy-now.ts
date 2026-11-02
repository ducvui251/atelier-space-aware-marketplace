/**
 * "Purchase" puts the work in the cart and goes to checkout. Checkout reloads the page, which cancels a request still in
 * flight, so the add must be finished first or the cart is empty there. null = go to checkout, else the message to show.
 */
export async function cartBeforeCheckout(inCart: boolean, addToCart: () => Promise<{ success: true } | { error: string }>): Promise<string | null> {
  if (inCart) return null;
  const result = await addToCart();
  return "error" in result ? result.error : null;
}
