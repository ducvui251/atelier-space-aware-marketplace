// Copies the storefront music library from one stack to another (your machine -> the VPS), so a track uploaded in the
// local admin does not have to be uploaded again by hand. Tracks keep their id on both machines, so a re-run only adds
// what is missing and the choices made in the admin stay valid.
//
//   node scripts/sync-music.mjs export <dir>                       local stack -> <dir>/tracks.json + <id>.mp3 files
//   node scripts/sync-music.mjs import <dir> [--home] [--selections]  <dir> -> this machine's stack (docker + psql)
//   node scripts/sync-music.mjs push <user@host> --repo <path on the host> [--home] [--selections]
//        export here, copy with scp, run `import` over ssh. Uses YOUR ssh keys; run it from your own terminal.
//
// --home        also set the homepage track as it is in the exported stack
// --selections  also give the same track to exhibitions with the same slug (exhibition ids differ per machine; slugs that
//               do not exist on the target are skipped and counted)
// Never deletes anything. Container names: POSTGRES_CONTAINER / GATEWAY_CONTAINER (defaults match docker compose locally).
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const POSTGRES = () => process.env.POSTGRES_CONTAINER ?? "datn-postgres-1";
const GATEWAY = () => process.env.GATEWAY_CONTAINER ?? "datn-web-gateway-1";
const MUSIC_DIR = "/app/data/music";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const quote = (value) => `'${String(value).replaceAll("'", "''")}'`;
const uuid = (value) => {
  if (!UUID.test(value)) throw new Error(`Not a track id: ${value}`);
  return `'${value}'::uuid`;
};

/** One idempotent upsert per track (empty text when there are none). */
export function buildUpsertSql(tracks) {
  return tracks
    .map((t) => `insert into admin.music_tracks (id, title, size_bytes, created_by) values (${uuid(t.id)}, ${quote(t.title)}, ${Math.trunc(Number(t.sizeBytes))}, ${quote(t.createdBy)}) on conflict (id) do update set title = excluded.title, size_bytes = excluded.size_bytes;`)
    .join("\n");
}

/** A file needs copying when the target has no file with that id, or one of another size. */
export function needsCopy(local, remoteSizes) {
  return remoteSizes.get(local.id) !== local.sizeBytes;
}

/** The homepage track and the per-exhibition tracks, each only when its flag is on. */
export function buildSelectionSql(selections, homeTrackId, flags) {
  const lines = [];
  if (flags.home) lines.push(`update admin.site_settings set home_music_track_id = ${homeTrackId === null ? "null" : uuid(homeTrackId)} where id = 1;`);
  if (flags.selections) for (const s of selections) lines.push(`update room_preview.exhibitions set music_track_id = ${uuid(s.trackId)} where slug = ${quote(s.slug)};`);
  return lines.join("\n");
}

const run = (file, args, input) => execFileSync(file, args, { encoding: "utf8", input, stdio: ["pipe", "pipe", "inherit"], maxBuffer: 64 * 1024 * 1024 });
const psql = (sql) => run("docker", ["exec", "-i", POSTGRES(), "psql", "-U", "atelier", "-d", "atelier", "-v", "ON_ERROR_STOP=1", "-At"], sql);

function exportStack(dir) {
  mkdirSync(dir, { recursive: true });
  const json = (sql) => JSON.parse(psql(sql).trim() || "null");
  const tracks = json(`select coalesce(json_agg(json_build_object('id', id, 'title', title, 'sizeBytes', size_bytes, 'createdBy', created_by) order by created_at), '[]') from admin.music_tracks;`);
  const homeTrackId = json(`select coalesce(to_json(home_music_track_id), 'null') from admin.site_settings where id = 1;`);
  const selections = json(`select coalesce(json_agg(json_build_object('slug', slug, 'trackId', music_track_id)), '[]') from room_preview.exhibitions where music_track_id is not null;`);
  for (const t of tracks) run("docker", ["cp", `${GATEWAY()}:${MUSIC_DIR}/${t.id}.mp3`, join(dir, `${t.id}.mp3`)]);
  writeFileSync(join(dir, "tracks.json"), JSON.stringify({ tracks, homeTrackId, selections }, null, 2));
  console.log(`exported ${tracks.length} track(s) to ${dir}`);
}

function importStack(dir, flags) {
  const { tracks, homeTrackId, selections } = JSON.parse(readFileSync(join(dir, "tracks.json"), "utf8"));
  const listing = run("docker", ["exec", GATEWAY(), "sh", "-c", `mkdir -p ${MUSIC_DIR} && find ${MUSIC_DIR} -maxdepth 1 -name '*.mp3' -printf '%f %s\\n'`]);
  const remote = new Map(listing.split("\n").filter(Boolean).map((line) => { const [name, size] = line.split(" "); return [name.replace(/\.mp3$/, ""), Number(size)]; }));
  let copied = 0;
  for (const t of tracks) {
    if (!needsCopy(t, remote)) continue;
    if (!existsSync(join(dir, `${t.id}.mp3`))) throw new Error(`Missing ${t.id}.mp3 in ${dir}`);
    run("docker", ["cp", join(dir, `${t.id}.mp3`), `${GATEWAY()}:${MUSIC_DIR}/${t.id}.mp3`]);
    copied++;
  }
  const sql = ["begin;", buildUpsertSql(tracks), buildSelectionSql(selections, homeTrackId, flags), "commit;"].filter(Boolean).join("\n");
  psql(sql);
  console.log(`imported ${tracks.length} track(s): ${copied} file(s) copied, ${tracks.length - copied} already there`);
}

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].replaceAll("\\", "/").split("/").pop())) {
  const [command, target, ...rest] = process.argv.slice(2);
  const flags = { home: rest.includes("--home"), selections: rest.includes("--selections") };
  const option = (name) => rest[rest.indexOf(name) + 1];
  if (command === "export" && target) exportStack(target);
  else if (command === "import" && target) importStack(target, flags);
  else if (command === "push" && target && option("--repo")) {
    const staging = join(process.env.SYNC_MUSIC_TMP ?? "D:/DOCKER_DATN/music-sync", String(Date.now()));
    exportStack(staging);
    const remoteDir = `/tmp/music-sync-${Date.now()}`;
    run("scp", ["-r", staging, `${target}:${remoteDir}`]);
    const flagArgs = [flags.home ? "--home" : "", flags.selections ? "--selections" : ""].filter(Boolean).join(" ");
    console.log(run("ssh", [target, `cd ${option("--repo")} && node scripts/sync-music.mjs import ${remoteDir} ${flagArgs}`]));
  } else {
    console.error("usage: sync-music.mjs export <dir> | import <dir> [--home] [--selections] | push <user@host> --repo <path> [--home] [--selections]");
    process.exit(1);
  }
}
