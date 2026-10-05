// Offline check for seed-decorated-exhibition.js: runs it against a fake catalog and fails on overlaps or works outside the free wall zones.
// Usage: node scripts/seed-decorated-exhibition.check.js   (checks every room)
const fs = require("fs");
const path = require("path");
const { spawnSync } = require("child_process");

const ROOM_CHECKS = {
  "vr-modern-gallery-decorated": { gap: 0.45, wallX: 5.41, free: { west: [[-9.8, -8.3], [-5.2, 9.8]], east: [[-9.8, 5.2], [8.3, 9.8]] } },
  "wood-skylight-gallery": { gap: 0.4, wallX: 2.85, free: { west: [[-5.3, 4.2]], east: [[-5.3, 4.2]] } },
};

if (process.argv[2]) {
  const template = process.argv[2];
  const check = ROOM_CHECKS[template];
  const src = fs.readFileSync(path.join(__dirname, "seed-decorated-exhibition.js"), "utf8");
  // fake catalog: 30 works of mixed sizes, 2 already hanging on the west wall
  const sizes = [[60, 80], [100, 70], [40, 50], [200, 150], [30, 30], [90, 120], [120, 90], [75, 50], [150, 200], [50, 70]];
  const artworks = Array.from({ length: 30 }, (_, i) => ({ id: "a" + i, title: "Work " + i, imageUrl: "x", widthCm: sizes[i % 10][0], heightCm: sizes[i % 10][1], verificationStatus: "verified" }));
  const existing = [{ id: "p0", artworkId: "a0", positionX: -check.wallX, positionZ: -2, scale: 1 }, { id: "p1", artworkId: "a1", positionX: -check.wallX, positionZ: 0.5, scale: 1 }];
  const posted = [];
  global.window = { SEED: { slug: "demo", dryRun: false, template } };
  global.fetch = async (url, init = {}) => {
    const method = init.method || "GET";
    let body = {};
    if (url === "/api/exhibitions") body = { items: [{ id: "e1", slug: "demo", title: "Demo", roomTemplateId: "vr-modern-gallery-room" }] };
    else if (url === "/api/exhibitions/artworks") body = { items: artworks };
    else if (url.endsWith("/placements") && method === "GET") body = { items: existing };
    else if (url.endsWith("/placements") && method === "POST") posted.push(JSON.parse(init.body));
    return { ok: true, status: 200, json: async () => body };
  };
  console.table = () => {};
  const log = console.log;
  console.log = () => {};
  eval(src);
  setTimeout(() => {
    console.log = log;
    const widthOf = (id, scale) => (artworks.find((a) => a.id === id).widthCm / 100) * scale;
    const all = [...existing, ...posted].map((p) => ({ x: p.positionX, z: p.positionZ, w: widthOf(p.artworkId, p.scale) }));
    let bad = 0;
    for (const [side, sign] of [["west", -1], ["east", 1]]) {
      const hung = all.filter((p) => Math.sign(p.x) === sign).sort((a, b) => a.z - b.z);
      for (let i = 1; i < hung.length; i++) {
        const gap = hung[i].z - hung[i].w / 2 - (hung[i - 1].z + hung[i - 1].w / 2);
        if (gap < check.gap - 0.01) { bad++; console.error(template, side, "gap too small", gap.toFixed(2)); }
      }
      // 1 cm tolerance below: the script rounds scale to 3 decimals
      for (const p of hung.filter((q) => !existing.some((e) => e.positionZ === q.z && Math.sign(e.positionX) === sign))) {
        if (!check.free[side].some(([from, to]) => p.z - p.w / 2 >= from - 0.01 && p.z + p.w / 2 <= to + 0.01)) { bad++; console.error(template, side, "outside free zone at z", p.z); }
      }
      console.log(template, side, hung.map((p) => p.z.toFixed(1)).join(" "));
    }
    console.log(template, "posted", posted.length, "total", all.length, bad ? "FAIL" : "ok");
    process.exit(bad ? 1 : 0);
  }, 300);
} else {
  let failed = false;
  for (const template of Object.keys(ROOM_CHECKS)) {
    const result = spawnSync(process.execPath, [__filename, template], { stdio: "inherit", timeout: 20000 });
    if (result.status !== 0) failed = true;
  }
  process.exit(failed ? 1 : 0);
}
