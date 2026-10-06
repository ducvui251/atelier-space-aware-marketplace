// Hangs ~20 catalog artworks on the side walls of a decorated room and switches an exhibition to it.
//
// Run it in the DevTools console of a browser tab that is signed in as the exhibition's owner or an
// admin, on the site you want to change (http://localhost:3000 or the production domain). It calls the
// same-origin /api/exhibitions routes with your session cookie, so no token or password is needed.
//
//   1. Dry run (default): prints the layout, changes nothing.
//   2. Apply:  window.SEED = { slug: "ndsaf", dryRun: false }  then paste the script again.
//   Another room: window.SEED = { slug, template: "wood-skylight-gallery", dryRun: false }
//   Brand-new exhibition (created and published): window.SEED = { slug: "my-show", title: "My show", create: true, template, dryRun: false }
//
// Existing placements are kept and their wall space is skipped. Add `clear: true` to delete them first.
(async () => {
  // Per room, in the centred frame of exhibition-room-options.ts: wall index = placementSurfaces index,
  // x = wall plane + 0.15 inwards, free = z ranges clear of doors and props, fit = [min, max, target] long side in metres.
  const ROOMS = {
    "vr-modern-gallery-decorated": {
      total: 20, gap: 0.45, fit: [0.8, 1.8, 1.1],
      walls: [
        { index: 0, x: -5.56 + 0.15, rotationY: 90, free: [[-9.8, -8.3], [-5.2, 9.8]] }, // west; skips the door gap at z≈-7
        { index: 1, x: 5.3 - 0.15, rotationY: -90, free: [[-9.8, 5.2], [8.3, 9.8]] }, // east; skips the recess at z≈7
      ],
    },
    "wood-skylight-gallery": {
      total: 16, gap: 0.4, fit: [0.5, 1.1, 0.85],
      walls: [
        { index: 0, x: -3 + 0.15, rotationY: 90, free: [[-5.3, 4.2]] }, // west; keeps clear of the angel and plants at the north end
        { index: 1, x: 3 - 0.15, rotationY: -90, free: [[-5.3, 4.2]] }, // east
      ],
    },
  };
  const TEMPLATE = window.SEED?.template ?? "vr-modern-gallery-decorated";
  const room = ROOMS[TEMPLATE];
  if (!room) throw new Error(`Unknown template "${TEMPLATE}"; known: ${Object.keys(ROOMS).join(", ")}`);
  const cfg = { slug: "ndsaf", total: room.total, dryRun: true, clear: false, ...(window.SEED ?? {}) };
  const SIDE_WALLS = room.walls;
  const GAP_M = room.gap;
  const EYE_LEVEL_M = 1.6;

  async function api(path, init) {
    const response = await fetch(path, { ...init, headers: { "content-type": "application/json", ...(init?.headers ?? {}) } });
    const body = await response.json().catch(() => null);
    if (!response.ok) throw new Error(`${init?.method ?? "GET"} ${path} -> ${response.status} ${body?.error ?? ""}`);
    return body;
  }

  let exhibition = (await api("/api/exhibitions")).items.find((item) => item.slug === cfg.slug);
  if (!exhibition && !cfg.create) throw new Error(`No exhibition with slug "${cfg.slug}" visible to this account (add create: true to make it)`);
  let created = false;
  if (!exhibition && !cfg.dryRun) {
    exhibition = await api("/api/exhibitions", { method: "POST", body: JSON.stringify({ title: cfg.title ?? cfg.slug, slug: cfg.slug, roomTemplateId: TEMPLATE }) });
    created = true;
  }
  exhibition ??= { id: null, title: cfg.title ?? cfg.slug, slug: cfg.slug, roomTemplateId: "(new)" }; // dry run for an exhibition that doesn't exist yet
  const artworks = (await api("/api/exhibitions/artworks")).items;
  const byId = new Map(artworks.map((artwork) => [artwork.id, artwork]));
  let placements = exhibition.id ? (await api(`/api/exhibitions/${exhibition.id}/placements`)).items : [];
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
  // Skip works under 30 cm or over 3 m on the long side (they'd be scaled too far to read as real art) and obvious test data.
  const candidates = artworks.filter((artwork) =>
    artwork.imageUrl && artwork.widthCm > 0 && artwork.heightCm > 0 && !placedIds.has(artwork.id)
    && Math.max(artwork.widthCm, artwork.heightCm) >= 30 && Math.max(artwork.widthCm, artwork.heightCm) <= 300
    && !/test/i.test(artwork.title)
    && (artwork.verificationStatus ?? artwork.status ?? "verified") === "verified");

  // Catalog sizes often include mounts (scrolls, albums) and do not match the photo; skip works whose catalog shape
  // differs from the image's by more than 30%, since they would hang as tiny or oddly shaped pictures.
  const MAX_STRETCH = 1.3;
  const naturalAspect = (url) => new Promise((resolve) => {
    if (typeof Image === "undefined") return resolve(null); // offline check (node): no image to measure
    const image = new Image();
    image.onload = () => resolve(image.naturalHeight ? image.naturalWidth / image.naturalHeight : null);
    image.onerror = () => resolve(null);
    image.src = url;
  });

  // Greedy: alternate walls, take the first gap along the wall that fits the work.
  const plan = [];
  const need = Math.max(0, cfg.total - placements.length);
  for (const artwork of candidates) {
    if (plan.length >= need) break;
    const imageAspect = await naturalAspect(artwork.imageUrl);
    if (imageAspect) {
      const stretch = (artwork.widthCm / artwork.heightCm) / imageAspect;
      if (stretch > MAX_STRETCH || stretch < 1 / MAX_STRETCH) continue;
    }
    const longSide = Math.max(artwork.widthCm, artwork.heightCm) / 100;
    const [minSide, maxSide, targetSide] = room.fit; // works outside [min, max] are scaled to the target so the wall reads evenly
    const scale = longSide < minSide || longSide > maxSide ? targetSide / longSide : 1;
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
  // The public page only shows published exhibitions: a newly created one is published unless publish: false.
  if (created ? cfg.publish !== false : cfg.publish === true) await api(`/api/exhibitions/${exhibition.id}`, { method: "PATCH", body: JSON.stringify({ status: "published" }) });
  console.log(`Done: open /exhibitions/${exhibition.slug}`);
})();
