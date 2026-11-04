#!/usr/bin/env bash
# Checks every artwork that has not been scanned for AI yet (ai_detection_status = 'none') with the open-source detector,
# on the stack of the docker compose project in the current directory (your machine, or the VPS). Run it once after
# deploying the AI detector, and again whenever the detector was down while artists uploaded.
#
#   bash scripts/apply-ai-detection.sh            dry run: writes the SQL and prints counts, changes nothing
#   bash scripts/apply-ai-detection.sh --apply    runs that SQL in one transaction
#
# Run from the repo root with the postgres, web-gateway and ai-classification-service services up (the gateway
# container reaches the detector and holds the image files). Safe to re-run: it only touches works still at 'none',
# and a work an artist or admin already acted on is never changed. The works it will scan are saved next to the SQL
# (before-ai.tsv); to undo, set ai_score, ai_model back to NULL and ai_detection_status back to 'none' for those ids.
# Output goes to OUT_DIR (default ./ai-detection-<timestamp>). A detected work moves to the AI galleries on the next
# sync (a minute, or "Hang AI works now" on the admin Config page).
set -euo pipefail
export MSYS_NO_PATHCONV=1 # Git Bash on Windows would rewrite /app/... paths given to docker

apply=false
[ "${1:-}" = "--apply" ] && apply=true
out="${OUT_DIR:-./ai-detection-$(date +%Y%m%d-%H%M%S)}"
mkdir -p "$out"

psql() { docker compose exec -T -e PGOPTIONS='-c client_min_messages=warning' postgres psql -U atelier -d atelier -v ON_ERROR_STOP=1 -q -At "$@"; }

# id <tab> main image <tab> declared method, for works never scanned.
psql -F $'\t' -c "select a.id, coalesce((select i.image_url from artist_artwork.artwork_images i where i.artwork_id = a.id order by i.is_primary desc, i.created_at limit 1), ''), a.creation_method from artist_artwork.artworks a where a.ai_detection_status = 'none' order by a.created_at, a.id" > "$out/before-ai.tsv"
echo "unscanned artworks: $(wc -l < "$out/before-ai.tsv")"

tmp=/app/apps/web-gateway/ai-provenance.tmp.mjs
docker compose cp scripts/ai-provenance.mjs "web-gateway:$tmp"
trap 'docker compose exec -T web-gateway rm -f "$tmp" >/dev/null 2>&1 || true' EXIT
docker compose exec -T web-gateway node "$tmp" < "$out/before-ai.tsv" > "$out/ai.sql"
echo "sql: $out/ai.sql ($(grep -c '^update' "$out/ai.sql") artworks)"

if [ "$apply" = true ]; then
  psql < "$out/ai.sql"
  echo "applied. The works that were scanned are listed in $out/before-ai.tsv"
else
  echo "dry run: nothing changed. Re-run with --apply to store the results."
fi
