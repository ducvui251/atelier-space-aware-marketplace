/**
 * Marks several orders as shipped through the same single-order request, one at a time (each one is checked and shipped by
 * the server on its own, and a carrier call must never run twice in parallel). One failing order does not stop the rest:
 * the result says which orders shipped and which failed with the server's own reason.
 */
export async function shipInSequence(
  ids: readonly string[],
  shipOne: (id: string) => Promise<unknown>,
  onProgress?: (done: number, total: number) => void,
): Promise<{ shipped: string[]; failed: { id: string; message: string }[] }> {
  const unique = [...new Set(ids)];
  const shipped: string[] = [];
  const failed: { id: string; message: string }[] = [];
  for (const [index, id] of unique.entries()) {
    try {
      await shipOne(id);
      shipped.push(id);
    } catch (error) {
      failed.push({ id, message: error instanceof Error && error.message ? error.message : "That didn't work. Try again." });
    }
    onProgress?.(index + 1, unique.length);
  }
  return { shipped, failed };
}
