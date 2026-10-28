#!/usr/bin/env bash
# Copies the production data to this machine so you can look at it, or build on top of it, without touching the VPS.
# Read-only on the VPS: it only runs pg_dump and tar (create). Nothing is written, stopped or restarted there.
#
#   bash scripts/pull-vps-data.sh db       the database  -> <out>/atelier.dump   (custom pg_dump format, ~35 MB)
#   bash scripts/pull-vps-data.sh images   artwork images -> <out>/images/        (~1.1 GB)
#   bash scripts/pull-vps-data.sh music    the music library -> <out>/music/
#   bash scripts/pull-vps-data.sh load-db <dir>
#                                          loads <dir>/atelier.dump into a SIDE database `atelier_vps` on the LOCAL postgres
#                                          container. Your own `atelier` database is not touched; look at it with
#                                          docker exec -it datn-postgres-1 psql -U atelier -d atelier_vps
#
#   bash scripts/pull-vps-data.sh replace-local-db <dir> --yes
#                                          REPLACES your local `atelier` database with <dir>/atelier.dump. A backup of the local
#                                          one is written first (<out base>/local-backup-<time>.dump); the app services are
#                                          stopped while it happens and started again afterwards.
#
# Where to connect comes from the environment, or from a .vps.env file in the repo root (ignored by git; never commit it):
#   VPS_HOST=user@host   VPS_KEY=/path/to/key.pem   VPS_REPO='~/atelier' (default; keep the quotes in .vps.env)
# Output goes to $VPS_PULL_DIR/<timestamp> (default D:/DOCKER_DATN/vps-pull). The data holds real users' details, so keep it
# outside the repository and off shared drives.
set -euo pipefail
export MSYS_NO_PATHCONV=1 # Git Bash on Windows would rewrite /app/... paths given to docker

[ -f .vps.env ] && . ./.vps.env
: "${VPS_HOST:?Set VPS_HOST (user@host) in the environment or in .vps.env}"
: "${VPS_KEY:?Set VPS_KEY (path to the ssh key) in the environment or in .vps.env}"
# The remote shell expands ~ (a ~ typed unquoted in .vps.env would be expanded on this machine instead).
repo="${VPS_REPO:-~/atelier}"
base="${VPS_PULL_DIR:-D:/DOCKER_DATN/vps-pull}"
local_postgres="${POSTGRES_CONTAINER:-datn-postgres-1}"

remote() { ssh -o BatchMode=yes -o ConnectTimeout=20 -i "$VPS_KEY" "$VPS_HOST" "$@"; }
remote_compose() { remote "cd $repo && docker compose exec -T $*"; }
new_out() { local dir="${OUT_DIR:-$base/$(date +%Y%m%d-%H%M%S)}"; mkdir -p "$dir"; echo "$dir"; }

command="${1:-}"
case "$command" in
  db)
    out=$(new_out)
    remote_compose postgres pg_dump -U atelier -Fc --no-owner atelier > "$out/atelier.dump"
    [ "$(head -c 5 "$out/atelier.dump")" = "PGDMP" ] || { echo "not a pg_dump file: $out/atelier.dump" >&2; exit 1; }
    echo "database -> $out/atelier.dump ($(du -h "$out/atelier.dump" | cut -f1))"
    ;;
  images)
    # Files are named by their content hash, so a name that is already here is complete: only the missing ones are fetched,
    # and an interrupted pull (OUT_DIR=<same dir>) simply continues where it stopped.
    out=$(new_out); mkdir -p "$out/images"
    dir=/app/apps/web-gateway/public/img/met-import
    remote_compose web-gateway ls -1 "$dir" | tr -d '' | sort > "$out/.remote-images"
    ls -1 "$out/images" | sort > "$out/.local-images"
    comm -23 "$out/.remote-images" "$out/.local-images" > "$out/.missing-images"
    echo "images: $(wc -l < "$out/.remote-images") on the VPS, $(wc -l < "$out/.missing-images") to fetch"
    if [ -s "$out/.missing-images" ]; then
      remote_compose web-gateway tar -C "$dir" -cf - -T - < "$out/.missing-images" | tar -xf - -C "$out/images"
    fi
    left=$(comm -23 "$out/.remote-images" <(ls -1 "$out/images" | sort) | wc -l)
    [ "$left" -eq 0 ] || { echo "images: $left still missing; run the same command again to continue" >&2; exit 1; }
    echo "images -> $out/images ($(ls "$out/images" | wc -l) files)"
    ;;
  music)
    out=$(new_out); mkdir -p "$out/music"
    remote_compose web-gateway tar -C /app/data/music -cf - . | tar -xf - -C "$out/music"
    echo "music -> $out/music ($(ls "$out/music" | wc -l) files)"
    ;;
  load-db)
    dir="${2:?usage: pull-vps-data.sh load-db <dir that holds atelier.dump>}"
    [ -f "$dir/atelier.dump" ] && [ "$(head -c 5 "$dir/atelier.dump")" = "PGDMP" ] || { echo "no usable atelier.dump in $dir" >&2; exit 1; }
    docker exec -i "$local_postgres" psql -U atelier -d postgres -v ON_ERROR_STOP=1 -q -c "drop database if exists atelier_vps" -c "create database atelier_vps"
    docker exec -i "$local_postgres" pg_restore -U atelier -d atelier_vps --no-owner --no-privileges < "$dir/atelier.dump"
    echo "loaded into the side database atelier_vps (your atelier database was not touched)"
    ;;
  replace-local-db)
    dir="${2:?usage: pull-vps-data.sh replace-local-db <dir that holds atelier.dump> --yes}"
    [ "${3:-}" = "--yes" ] || { echo "This REPLACES the local atelier database with $dir/atelier.dump (a backup is written first). Re-run with --yes." >&2; exit 1; }
    [ -f "$dir/atelier.dump" ] && [ "$(head -c 5 "$dir/atelier.dump")" = "PGDMP" ] || { echo "no usable atelier.dump in $dir" >&2; exit 1; }
    mkdir -p "$base"
    backup="$base/local-backup-$(date +%Y%m%d-%H%M%S).dump"
    docker exec "$local_postgres" pg_dump -U atelier -Fc atelier > "$backup"
    [ "$(head -c 5 "$backup")" = "PGDMP" ] || { echo "the backup of the local database failed; nothing was changed" >&2; exit 1; }
    echo "local database backed up to $backup ($(du -h "$backup" | cut -f1))"
    services=$(docker compose ps --services | grep -v -E '^(postgres|message-broker)$' || true)
    # shellcheck disable=SC2086
    docker compose stop $services >/dev/null
    status=0
    docker exec -i "$local_postgres" psql -U atelier -d postgres -v ON_ERROR_STOP=1 -q -c "drop database atelier with (force)" -c "create database atelier" || status=$?
    [ "$status" -ne 0 ] || docker exec -i "$local_postgres" pg_restore -U atelier -d atelier --no-owner < "$dir/atelier.dump" || status=$?
    # shellcheck disable=SC2086
    docker compose start $services >/dev/null
    [ "$status" -eq 0 ] && echo "local atelier database replaced; services started again" || echo "restore exited with $status (see the messages above); services were started again; the old database is in $backup" >&2
    exit "$status"
    ;;
  *)
    sed -n '2,24p' "$0" | sed 's/^# \{0,1\}//'
    exit 1
    ;;
esac
