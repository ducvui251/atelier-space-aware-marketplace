#!/usr/bin/env bash
set -euo pipefail
export MSYS_NO_PATHCONV=1
# Require room for new images, rollback images and a backup; never prune automatically.
minimum_kb="${RELEASE_MIN_FREE_KB:-8388608}"
[[ "$minimum_kb" =~ ^[0-9]+$ ]] || exit 1
root=$(docker info --format '{{.DockerRootDir}}')
# Docker's user may not have host filesystem access to its data directory.
available=$(docker run --rm --network none --read-only --pull never --entrypoint df --mount "type=bind,src=$root,dst=/docker-data,readonly" postgres:16-alpine -Pk /docker-data | awk 'NR==2 {print $4}')
[ "$available" -ge "$minimum_kb" ] || { echo "Insufficient Docker disk: ${available}KB free; need ${minimum_kb}KB (adjust only after measuring release/backup sizes)" >&2; exit 1; }
docker stats --no-stream --format '{{.Name}} {{.MemUsage}} {{.CPUPerc}}'
docker system df
echo 'Resource preflight passed; no volumes, backups or images removed'
