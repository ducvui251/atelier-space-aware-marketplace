#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."

# Exercise the bundle workflow with both an already deployed and an older revision.
bundle_script=$(awk '
  /- name: Create incremental Git bundle/ { bundle=1 }
  bundle && /run: \|/ { capture=1; next }
  capture && /^      - name:/ { exit }
  capture { sub(/^          /, ""); print }
' .github/workflows/ci.yml)
bundle_test_dir=$(mktemp -d)
trap 'rm -rf "$bundle_test_dir"' EXIT
(
  cd "$bundle_test_dir"
  git init -q source
  cd source
  git -c user.name=Test -c user.email=test@example.com commit -q --allow-empty -m initial
  export DEPLOYED_SHA=$(git rev-parse HEAD)
  export RUNNER_TEMP="$bundle_test_dir"
  git clone -q . ../deployed
  for scenario in same newer; do
    if [ "$scenario" = newer ]; then
      git -c user.name=Test -c user.email=test@example.com commit -q --allow-empty -m newer
    fi
    bash -euo pipefail -c "$bundle_script"
    git -C ../deployed fetch -q "$RUNNER_TEMP/vps-deploy.bundle" HEAD:refs/remotes/cd/deploy
    [ "$(git -C ../deployed rev-parse refs/remotes/cd/deploy)" = "$(git rev-parse HEAD)" ]
  done
)

# Exercise the actual workflow block with a migration command that consumes stdin.
result=$(
  git() { :; }
  docker() { :; }
  rm() { :; }
  grep() { echo ATELIER_INTERNAL_SERVICE_TOKEN=test; }
  bash() {
    case "$1" in
      scripts/apply-migrations.sh) cat >/dev/null ;;
      scripts/smoke-test.sh) echo smoke-tested ;;
      *) : ;;
    esac
  }
  node() { cat >/dev/null; echo digest-deployed; }
  export -f git docker rm grep bash node
  export repo=. target_sha=test bundle_path=test COMPOSE_PROJECT_NAME=test public_url=https://test.invalid
  awk '
    /# Parse the whole block before commands run/ { capture=1; next }
    capture { sub(/^          /, ""); print }
    capture && /} <\/dev\/null/ { exit }
  ' .github/workflows/ci.yml | command bash -se
)
[ "$result" = digest-deployed ]
node --test scripts/release.test.mjs

# Mock only Docker; run the real image verification script for each outcome.
docker() {
  case "$*" in
    'compose config --services') echo web-gateway ;;
    'compose ps -q web-gateway') [ "$scenario" = missing ] || echo container ;;
    "inspect --format {{.Config.Image}} container") echo atelier-web-gateway ;;
    "image inspect --format {{.Id}} atelier-web-gateway") echo new-image ;;
    "inspect --format {{.Image}} container")
      if [ "$scenario" = stale ]; then echo old-image; else echo new-image; fi ;;
    *) return 1 ;;
  esac
}
export -f docker
export scenario=current
bash scripts/verify-deployed-images.sh
for scenario in stale missing; do
  export scenario
  if bash scripts/verify-deployed-images.sh; then
    echo "Verification incorrectly accepted $scenario deployment" >&2
    exit 1
  fi
done
echo "Deployment regression checks passed."
