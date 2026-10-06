#!/usr/bin/env bash
# Applies the supabase/migrations/*.sql files this database has not seen yet.
#
# Postgres only runs that folder (docker-entrypoint-initdb.d) when its data
# volume is first created, so an existing database such as the VPS never
# receives a new file on its own. Applied files are recorded in
# public.schema_migrations; each file runs in a single transaction together
# with its record, so a failing file changes nothing and stops the deploy.
#
# Run from the repo root, with the postgres service up. Not meant for a fresh
# volume (initdb already applied everything there). Migrations must not use
# CREATE INDEX CONCURRENTLY or their own BEGIN/COMMIT (single transaction).
set -euo pipefail

# Files up to this number were applied by hand before this runner existed; on the
# first run they are recorded as applied instead of being run again.
baseline="${MIGRATIONS_BASELINE:-0031}"
dir="${MIGRATIONS_DIR:-supabase/migrations}"

psql() { docker compose exec -T -e PGOPTIONS='-c client_min_messages=warning' postgres psql -U atelier -d atelier -v ON_ERROR_STOP=1 -q -tA "$@"; }

first_run=$(psql -c "select to_regclass('public.schema_migrations') is null")
psql -c "create table if not exists public.schema_migrations (filename text primary key, applied_at timestamptz not null default now())"

applied=0
for file in "$dir"/*.sql; do
  name=$(basename "$file")
  [ -z "$(psql -c "select 1 from public.schema_migrations where filename = '$name'")" ] || continue

  if [ "$first_run" = t ] && [[ ! "${name%%_*}" > "$baseline" ]]; then
    psql -c "insert into public.schema_migrations (filename) values ('$name')"
    echo "baseline  $name"
    continue
  fi

  { cat "$file"; printf "\ninsert into public.schema_migrations (filename) values ('%s');\n" "$name"; } | psql --single-transaction -f - >/dev/null
  echo "applied   $name"
  applied=$((applied + 1))
done
echo "Migrations up to date ($applied applied this run)."
