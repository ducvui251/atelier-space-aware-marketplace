const RESERVED = new Set(["manage", "contribute"]);

/** Which exhibition's music a page asks for: the slug on /exhibitions/<slug>, none anywhere else (they use the homepage track). */
export function musicScopeFor(pathname: string): { exhibitionSlug: string | null } {
  const match = /^\/exhibitions\/([^/]+)\/?$/.exec(pathname);
  return { exhibitionSlug: match && !RESERVED.has(match[1]) ? decodeURIComponent(match[1]) : null };
}
