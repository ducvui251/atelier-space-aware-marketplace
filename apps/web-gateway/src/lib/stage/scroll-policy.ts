import { roomIndexForPath } from "@/lib/stage/stage-rooms";

/**
 * Push navigation into a stage route must open at the hero: Next scrolls to the new segment's first node,
 * which sits in the sheet below the 100svh hero. First mount (reload) and back/forward keep the browser's scroll,
 * and a destination with a hash (/#collections) is left to Next's own scroll to the anchor.
 */
export function shouldResetScroll({ prev, next, traversal, hash }: { prev: string | null; next: string; traversal: boolean; hash: boolean }): boolean {
  return prev !== null && prev !== next && !traversal && !hash && roomIndexForPath(next) !== null;
}
