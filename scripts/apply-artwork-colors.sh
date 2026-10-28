#!/usr/bin/env bash
# Fills every artwork's main colours (artist_artwork.artworks.dominant_colors) from its own image, on the stack of the
# docker compose project in the current directory (your machine, or the VPS). The colour sheet in the artworks filter
# shows grey dots for any colour name outside its 16-colour palette; this replaces the old names with palette names.
#
#   bash scripts/apply-artwork-colors.sh            dry run: writes the SQL and prints counts, changes nothing
#   bash scripts/apply-artwork-colors.sh --apply    runs that SQL in one transaction
#
# Run from the repo root with the postgres and web-gateway services up (the gateway container holds `sharp` and the
# image files). Safe to re-run: the result only depends on the images. The colours as they were before are saved next
# to the SQL (before-colors.tsv), so a change can be undone. Output goes to OUT_DIR (default ./colors-<timestamp>).
set -euo pipefail
export MSYS_NO_PATHCONV=1 # Git Bash on Windows would rewrite /app/... paths given to docker

apply=false
[ "${1:-}" = "--apply" ] && apply=true
out="${OUT_DIR:-./colors-$(date +%Y%m%d-%H%M%S)}"
mkdir -p "$out"

psql() { docker compose exec -T -e PGOPTIONS='-c client_min_messages=warning' postgres psql -U atelier -d atelier -v ON_ERROR_STOP=1 -q -At "$@"; }

# id <tab> main image path <tab> current colours, one artwork per line.
psql -F $'\t' -c "select a.id, coalesce((select i.image_url from artist_artwork.artwork_images i where i.artwork_id = a.id order by i.is_primary desc, i.created_at limit 1), ''), a.dominant_colors::text from artist_artwork.artworks a order by a.created_at, a.id" > "$out/before-colors.tsv"
echo "artworks: $(wc -l < "$out/before-colors.tsv")"

# The script needs `sharp`, which lives next to the gateway app, so it runs from inside that folder (and is removed again).
tmp=/app/apps/web-gateway/artwork-colors.tmp.mjs
docker compose cp scripts/artwork-colors.mjs "web-gateway:$tmp"
trap 'docker compose exec -T web-gateway rm -f "$tmp" >/dev/null 2>&1 || true' EXIT
docker compose exec -T web-gateway node "$tmp" < "$out/before-colors.tsv" > "$out/colors.sql"
echo "sql: $out/colors.sql ($(grep -c '^update' "$out/colors.sql") artworks)"

if [ "$apply" = true ]; then
  psql < "$out/colors.sql"
  echo "applied. Undo: the old colours are in $out/before-colors.tsv"
else
  echo "dry run: nothing changed. Re-run with --apply to write the colours."
fi
