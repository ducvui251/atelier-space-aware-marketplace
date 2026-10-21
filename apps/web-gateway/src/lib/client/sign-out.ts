/** Ends the session and always lands on /login, even when the sign-out request fails (the page may be role-restricted or the account suspended). */
export async function signOut(post: () => Promise<unknown>, navigate: (href: string) => void): Promise<void> {
  await post().catch(() => undefined);
  navigate("/login");
}
