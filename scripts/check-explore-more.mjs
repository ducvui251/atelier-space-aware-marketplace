// Live check of "Explore more" against a running gateway. Read-only: no login, nothing is mutated.
// Env: GATEWAY_URL (default http://localhost:3000).
const base = process.env.GATEWAY_URL ?? "http://localhost:3000";
const nobody = "00000000-0000-4000-8000-000000000000";
let failed = 0;
const check = (name, ok, extra = "") => {
  if (!ok) failed = 1;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok ? "" : ` ${extra}`}`);
};
const call = async (path, init) => {
  const res = await fetch(base + path, init);
  return { status: res.status, json: await res.json().catch(() => null) };
};

try {
  // Page through the catalog (60 per page, at most 5 pages) until we have one artwork in a published
  // exhibition and one in none. Explore answers 100 ids at most, so a page always fits one request.
  let hung, bare, pages = 0;
  while (pages < 5 && !(hung && bare)) {
    const list = await call(`/api/artworks?page=${++pages}&limit=60`);
    if (list.status !== 200) throw new Error(`GET /api/artworks page ${pages} answered ${list.status}`);
    const ids = (list.json?.items ?? []).map((a) => a.id);
    if (!ids.length) break;
    const ex = await call(`/api/artworks/explore?ids=${ids}`);
    if (ex.status !== 200) throw new Error(`GET /api/artworks/explore answered ${ex.status}`);
    for (const it of ex.json?.items ?? []) {
      if (it.exhibition) hung ??= it;
      else bare ??= it;
    }
  }
  if (!hung) throw new Error(`no artwork in a published exhibition (${pages} pages examined)`);
  if (!bare) throw new Error(`no artwork outside every published exhibition (${pages} pages examined)`);
  const slug = hung.exhibition.slug;
  console.log(`INFO in exhibition: ${hung.artworkId} (${slug}); in none: ${bare.artworkId}`);

  const again = (await call(`/api/artworks/explore?ids=${hung.artworkId}`)).json?.items?.[0];
  check("exhibition artwork -> exhibition.slug", again?.exhibition?.slug === slug && !!again.exhibition.title, JSON.stringify(again));
  const none = (await call(`/api/artworks/explore?ids=${bare.artworkId}`)).json?.items?.[0];
  check("artwork in no exhibition -> exhibition:null", none?.exhibition === null, JSON.stringify(none));
  const bad = await call("/api/artworks/explore?ids=nope");
  check("explore?ids=nope -> 200 {items:[]}", bad.status === 200 && bad.json?.items?.length === 0, JSON.stringify(bad));
  const put = await call(`/api/artworks/${hung.artworkId}/explore`, { method: "PUT", headers: { "content-type": "application/json" }, body: '{"enabled":true}' });
  check("old PUT /api/artworks/<id>/explore -> 404/405", [404, 405].includes(put.status), String(put.status));
  for (const [what, id] of [["artwork", hung.artworkId], ["unknown artwork", nobody]]) {
    const r = await fetch(`${base}/exhibitions/${slug}?artwork=${id}`);
    check(`exhibition page with ${what} ?artwork= -> 200`, r.status === 200, String(r.status));
  }
} catch (e) {
  failed = 1;
  console.log(`FAIL setup: ${e.cause?.message ?? e.message} (GATEWAY_URL=${base})`);
}
process.exitCode = failed;
