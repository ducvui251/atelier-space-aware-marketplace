#!/usr/bin/env bash
set -euo pipefail
DUMP_FILE="${1:?Usage: restore-db.sh DUMP [new_restore_test_database]}"
TARGET_DB="${2:-atelier_restore_test_$(date +%Y%m%d%H%M%S)_${RANDOM}}"
[[ "$TARGET_DB" =~ ^[a-z][a-z0-9_]{0,62}$ && "$TARGET_DB" == *_restore_test* ]] || { echo 'Restore requires a new *_restore_test database' >&2; exit 1; }
source "$(dirname "$0")/db-container.sh"
[ "$TARGET_DB" != "$DB_NAME" ] || { echo 'Refusing to overwrite source database' >&2; exit 1; }
[ -s "$DUMP_FILE" ] && [ -f "$DUMP_FILE.counts" ] || { echo 'Dump and verification sidecar required' >&2; exit 1; }
# createdb fails if the target exists; never continue into an existing database.
docker exec "$CONTAINER" createdb -U "$DB_USER" --template=template0 "$TARGET_DB"
docker exec -i "$CONTAINER" pg_restore -U "$DB_USER" -d "$TARGET_DB" --exit-on-error --single-transaction < "$DUMP_FILE"
actual=$(fingerprint_db "$TARGET_DB")
expected=$(cat "$DUMP_FILE.counts")
[ "$actual" = "$expected" ] || { echo 'Restore verification failed: row counts/schema ACL mismatch' >&2; exit 1; }
psql_db "$TARGET_DB" -c 'SET ROLE artist_artwork_service; SELECT count(*) FROM artist_artwork.artworks;' >/dev/null
psql_db "$TARGET_DB" -c 'SET ROLE commerce_service; SELECT count(*) FROM commerce.orders;' >/dev/null
if psql_db "$TARGET_DB" -c 'SET ROLE commerce_service; SELECT count(*) FROM artist_artwork.artworks;' >/dev/null 2>&1; then
  echo 'Restore verification failed: schema isolation broken' >&2; exit 1
fi
echo "Restore verified: $TARGET_DB; row counts, schema ACLs, business reads and cross-schema denial matched"
