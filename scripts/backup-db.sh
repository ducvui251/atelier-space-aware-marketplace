#!/usr/bin/env bash
set -euo pipefail
source "$(dirname "$0")/db-container.sh"
OUT_DIR="${1:-./backups}"
mkdir -p "$OUT_DIR"
umask 077
OUT_FILE="$OUT_DIR/${DB_NAME}_$(date +%Y%m%dT%H%M%S)_${RANDOM}.dump"
temp="/tmp/atelier-backup-${RANDOM}-$$"
trap 'docker exec "$CONTAINER" rm -f "$temp.snapshot" "$temp.dump" "$temp.counts" "$temp.failed"' EXIT
# pg_dump and counts use one exported snapshot, even while checkout writes continue.
{
  printf 'BEGIN ISOLATION LEVEL REPEATABLE READ;\n\\o %s.snapshot\nSELECT pg_export_snapshot();\n\\o\n' "$temp"
  printf '\\! pg_dump -U "%s" -d "%s" --format=custom --snapshot="$(cat %s.snapshot)" --file="%s.dump" || touch "%s.failed"\n' "$DB_USER" "$DB_NAME" "$temp" "$temp" "$temp"
  printf '\\o %s.counts\n' "$temp"
  fingerprint_sql
  printf '\\o\nCOMMIT;\n'
} | psql_db "$DB_NAME"
docker exec "$CONTAINER" test ! -e "$temp.failed"
docker cp "$CONTAINER:$temp.dump" "$OUT_FILE"
docker cp "$CONTAINER:$temp.counts" "$OUT_FILE.counts"
chmod 600 "$OUT_FILE" "$OUT_FILE.counts"
echo "Backup written to $OUT_FILE"
