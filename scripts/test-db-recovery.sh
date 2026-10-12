#!/usr/bin/env bash
set -euo pipefail
export COMPOSE_PROJECT_NAME=atelier-release-test
export COMPOSE_FILE=.runtime-logs/release-test.compose.json
export POSTGRES_DB=atelier POSTGRES_USER=atelier
out=.runtime-logs/recovery-backup
mkdir -p "$out"
result=$(bash scripts/backup-db.sh "$out")
echo "$result"
dump=${result#Backup written to }
bash scripts/restore-db.sh "$dump"
for invalid in atelier 'atelier;DROP DATABASE atelier' atelier_restore_test_existing; do
  if [ "$invalid" = atelier_restore_test_existing ]; then
    docker compose exec -T postgres createdb -U atelier "$invalid"
  fi
  if bash scripts/restore-db.sh "$dump" "$invalid"; then
    echo "Unsafe restore accepted: $invalid" >&2; exit 1
  fi
done
echo 'Database recovery passed: restore verified; overwrite and SQL injection rejected'
