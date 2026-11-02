/** What a list that loads in shows: a list with items keeps them while it refreshes; "empty" only once loading has finished. */
export function listState(loading: boolean, count: number): "loading" | "empty" | "items" {
  if (count > 0) return "items";
  return loading ? "loading" : "empty";
}

/**
 * Checkout's address choice is not known yet while the saved addresses load, nor for the render between their arrival and the
 * default being selected (an effect does that); showing the plain form then makes it flash before the picker replaces it.
 * A refresh after the list has loaded is not pending either (nothing blinks back into a skeleton). A failed load is not
 * pending: the plain form is the answer.
 */
export function addressChoicePending(input: { buyer: boolean; loading: boolean; loaded: boolean; selected: string | null }): boolean {
  return input.buyer && ((input.loading && !input.loaded) || (input.loaded && input.selected === null));
}
