#!/usr/bin/env bash
set -euo pipefail
export MSYS_NO_PATHCONV=1
DB_NAME="${POSTGRES_DB:-atelier}"
DB_USER="${POSTGRES_USER:-atelier}"
[[ "$DB_NAME" =~ ^[a-z][a-z0-9_]{0,62}$ ]] || { echo 'Invalid source database name' >&2; exit 1; }
[[ "$DB_USER" =~ ^[a-z][a-z0-9_]{0,62}$ ]] || { echo 'Invalid database user' >&2; exit 1; }
CONTAINER=$(docker compose ps -q postgres)
[ -n "$CONTAINER" ] || { echo 'No running postgres in selected Compose project' >&2; exit 1; }
psql_db() { docker exec -i "$CONTAINER" psql -U "$DB_USER" -d "$1" -v ON_ERROR_STOP=1 -q -tA "${@:2}"; }
fingerprint_sql() {
  cat <<'SQL'
CREATE TEMP TABLE restore_counts (name text, rows bigint);
DO $$ DECLARE r record; n bigint; BEGIN
  FOR r IN SELECT schemaname,tablename FROM pg_tables WHERE schemaname IN ('public','account','artist_artwork','catalog_discovery','commerce','recommendation','verification','room_preview','admin') ORDER BY 1,2 LOOP
    EXECUTE format('SELECT count(*) FROM %I.%I',r.schemaname,r.tablename) INTO n;
    INSERT INTO restore_counts VALUES (r.schemaname||'.'||r.tablename,n);
  END LOOP;
END $$;
SELECT name||'|'||rows FROM restore_counts ORDER BY name;
SELECT 'ACL|'||nspname||'|'||coalesce(nspacl::text,'') FROM pg_namespace WHERE nspname IN ('public','account','artist_artwork','catalog_discovery','commerce','recommendation','verification','room_preview','admin') ORDER BY nspname;
SQL
}
fingerprint_db() { fingerprint_sql | psql_db "$1"; }
