#!/usr/bin/env bash
# Health alone cannot prove that a newly built image is actually serving traffic.
set -euo pipefail

for service in $(docker compose config --services); do
  container=$(docker compose ps -q "$service")
  if [ -z "$container" ]; then
    echo "Missing running container: $service" >&2
    exit 1
  fi
  image=$(docker inspect --format '{{.Config.Image}}' "$container")
  expected=$(docker image inspect --format '{{.Id}}' "$image")
  actual=$(docker inspect --format '{{.Image}}' "$container")
  if [ "$actual" != "$expected" ]; then
    echo "Stale container: $service (running $actual, built $expected)" >&2
    exit 1
  fi
  echo "Current image: $service ($actual)"
done
