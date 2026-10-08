import { roomIndexForPath } from "@/lib/stage/stage-rooms";

/**
 * Push navigation into a stage route must open at the hero: Next scrolls to the new segment's first node,
 * which sits in the sheet below the 100svh hero. First mount (reload) and back/forward keep the browser's scroll.
 */
export function shouldResetScroll({ prev, next, traversal }: { prev: string | null; next: string; traversal: boolean }): boolean {
  return prev !== null && prev !== next && !traversal && roomIndexForPath(next) !== null;
}
