// Hangs ~20 catalog artworks on the side walls of the "VR Modern Gallery · Decorated" room and
// switches an exhibition to that room.
//
// Run it in the DevTools console of a browser tab that is signed in as the exhibition's owner or an
// admin, on the site you want to change (http://localhost:3000 or the production domain). It calls the
// same-origin /api/exhibitions routes with your session cookie, so no token or password is needed.
//
//   1. Dry run (default): prints the layout, changes nothing.
//   2. Apply:  window.SEED = { slug: "ndsaf", dryRun: false }  then paste the script again.
//
// Existing placements are kept and their wall space is skipped. Add `clear: true` to delete them first.
(async () => {
  const cfg = { slug: "ndsaf", total: 20, dryRun: true, clear: false, ...(window.SEED ?? {}) };
  const TEMPLATE = "vr-modern-gallery-decorated";
  const SIDE_WALLS = [
    { index: 0, x: -5.56 + 0.15, rotationY: 90, free: [[-9.8, -8.3], [-5.2, 9.8]] }, // west wall; skips the door gap at z≈-7
    { index: 1, x: 5.3 - 0.15, rotationY: -90, free: [[-9.8, 5.2], [8.3, 9.8]] }, // east wall; skips the recess at z≈7
  ];
  const TARGET_LONG_SIDE_M = 1.1; // works outside 0.8–1.8 m are scaled to this so the wall reads evenly
  const GAP_M = 0.45;
  const EYE_LEVEL_M = 1.6;

  async function api(path, init) {
    const response = await fetch(path, { ...init, headers: { "content-type": "application/json", ...(init?.headers ?? {}) } });
    const body = await response.json().catch(() => null);
    if (!response.ok) throw new Error(`${init?.method ?? "GET"} ${path} -> ${response.status} ${body?.error ?? ""}`);
    return body;
  }

  const exhibition = (await api("/api/exhibitions")).items.find((item) => item.slug === cfg.slug);
  if (!exhibition) throw new Error(`No exhibition with slug "${cfg.slug}" visible to this account`);
  const artworks = (await api("/api/exhibitions/artworks")).items;
  const byId = new Map(artworks.map((artwork) => [artwork.id, artwork]));
  let placements = (await api(`/api/exhibitions/${exhibition.id}/placements`)).items;
  if (cfg.clear && !cfg.dryRun) {
    for (const placement of placements) await api(`/api/exhibitions/${exhibition.id}/placements/${placement.id}`, { method: "DELETE" });
    placements = [];
  }

  const sizeOf = (artwork, scale = 1) => ({ w: (artwork.widthCm / 100) * scale, h: (artwork.heightCm / 100) * scale });
  const taken = SIDE_WALLS.map(() => []);
  for (const placement of placements) {
    const artwork = byId.get(placement.artworkId);
    const wall = placement.positionX < 0 ? 0 : 1;
    const half = (artwork ? sizeOf(artwork, placement.scale).w : 1) / 2;
    taken[wall].push([placement.positionZ - half, placement.positionZ + half]);
  }

  const placedIds = new Set(placements.map((placement) => placement.artworkId));
  const candidates = artworks.filter((artwork) =>
    artwork.imageUrl && artwork.widthCm > 0 && artwork.heightCm > 0 && !placedIds.has(artwork.id)
    && (artwork.verificationStatus ?? artwork.status ?? "verified") === "verified");

  // Greedy: alternate walls, take the first gap along the wall that fits the work.
  const plan = [];
  const need = Math.max(0, cfg.total - placements.length);
  for (const artwork of candidates) {
    if (plan.length >= need) break;
    const longSide = Math.max(artwork.widthCm, artwork.heightCm) / 100;
    const scale = longSide < 0.8 || longSide > 1.8 ? TARGET_LONG_SIDE_M / longSide : 1;
    const { w, h } = sizeOf(artwork, scale);
    for (const wallIndex of [plan.length % 2, (plan.length + 1) % 2]) {
      const wall = SIDE_WALLS[wallIndex];
      const blocked = [...taken[wallIndex]].sort((a, b) => a[0] - b[0]);
      let found = null;
      for (const [from, to] of wall.free) {
        let z = from + w / 2;
        while (z + w / 2 <= to) {
          const clash = blocked.find(([start, end]) => z + w / 2 + GAP_M > start && z - w / 2 - GAP_M < end);
          if (!clash) { found = z; break; }
          z = clash[1] + w / 2 + GAP_M + 1e-6; // epsilon: otherwise float error can re-detect the same clash forever
        }
        if (found !== null) break;
      }
      if (found === null) continue;
      taken[wallIndex].push([found - w / 2, found + w / 2]);
      plan.push({
        artworkId: artwork.id, title: artwork.title, wall: wallIndex === 0 ? "west" : "east", widthM: +w.toFixed(2),
        body: {
          artworkId: artwork.id, wallId: `premade-${TEMPLATE}-${wall.index}`, scale: +scale.toFixed(3), frameStyle: "dark-wood", order: placements.length + plan.length,
          positionX: wall.x, positionY: Math.max(EYE_LEVEL_M, h / 2 + 0.1), positionZ: +found.toFixed(3), rotationX: 0, rotationY: wall.rotationY, rotationZ: 0,
        },
      });
      break;
    }
  }

  console.table(plan.map(({ title, wall, widthM, body }) => ({ title, wall, widthM, z: body.positionZ, scale: body.scale })));
  console.log(`${exhibition.title}: ${placements.length} existing + ${plan.length} new = ${placements.length + plan.length} (target ${cfg.total}); candidates ${candidates.length}; template ${exhibition.roomTemplateId} -> ${TEMPLATE}`);
  if (cfg.dryRun) return console.log("Dry run only. Set window.SEED = { slug, dryRun: false } and run again to apply.");

  if (exhibition.roomTemplateId !== TEMPLATE) await api(`/api/exhibitions/${exhibition.id}`, { method: "PATCH", body: JSON.stringify({ roomTemplateId: TEMPLATE }) });
  for (const { body } of plan) await api(`/api/exhibitions/${exhibition.id}/placements`, { method: "POST", body: JSON.stringify(body) });
  console.log(`Done: open /exhibitions/${exhibition.slug}`);
})();
