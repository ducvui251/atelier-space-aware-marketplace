/** Ends the session and always lands on /login, even when the sign-out request fails (the page may be role-restricted or the account suspended). */
export async function signOut(post: () => Promise<unknown>, navigate: (href: string) => void): Promise<void> {
  await post().catch(() => undefined);
  navigate("/login");
}

/**
 * Holds back clearing the session until the browser has really arrived on /login. Clearing it the moment navigation
 * starts (before the next page has loaded) made the signed-in screen swap itself for its "Sign in required" gate for a
 * moment, which showed as a flash of the old layout. If the arrival is never reported (a stuck navigation), the
 * session is cleared after `fallbackMs` anyway.
 */
export function createDeferredClear(clear: () => void, fallbackMs = 3000) {
  let pending = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const run = () => {
    if (!pending) return;
    pending = false;
    clearTimeout(timer);
    clear();
  };
  return {
    start() {
      pending = true;
      clearTimeout(timer);
      timer = setTimeout(run, fallbackMs);
    },
    /** Call with the current pathname whenever it changes. */
    onPath(pathname: string) {
      if (pending && pathname === "/login") run();
    },
    isPending: () => pending,
  };
}
