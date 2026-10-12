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

# Run the actual CI cleanup blocks before and after configuration generation.
workflow="$PWD/.github/workflows/ci.yml"
extract_step() {
  awk -v step="$1" '
    $0 == "      - name: " step { selected=1; next }
    selected && /run: \|/ { capture=1; next }
    capture && (/^      - / || /^  [a-z].*:/) { exit }
    capture { sub(/^          /, ""); print }
  ' "$workflow"
}
logs_script=$(extract_step 'Dump logs on failure')
cleanup_script=$(extract_step 'Tear down isolated stacks')
for scenario in absent present failure; do
  fixture="$bundle_test_dir/cleanup-$scenario"
  mkdir -p "$fixture/.runtime-logs"
  if [ "$scenario" != absent ]; then
    touch "$fixture/.runtime-logs/release-test.compose.json" "$fixture/.runtime-logs/release-integration.json"
  fi
  (
    cd "$fixture"
    export scenario
    docker() {
      printf '%s\n' "$*" >> calls.txt
      if [ "$scenario" = failure ] && [[ "$*" == *'-p atelier-release-test '* ]]; then return 1; fi
    }
    export -f docker
    if [ "$scenario" != failure ]; then
      command bash -e -c "$logs_script"
      command bash -e -c "$cleanup_script"
    else
      if command bash -e -c "$cleanup_script"; then
        echo 'Cleanup failure was incorrectly ignored' >&2; exit 1
      fi
    fi
    grep -q 'atelier-release-registry-test' calls.txt
    if [ "$scenario" = absent ]; then
      [ "$(wc -l < calls.txt)" -eq 1 ]
    else
      grep -q 'atelier-release-integration-test' calls.txt
      grep -q -- '-p atelier-release-test ' calls.txt
    fi
  )
done
revision_script=$(extract_step 'Read current VPS revision')
auth_script=$(extract_step 'Authenticate VPS registry pulls')
(
  export GHCR_TOKEN=isolated-token GITHUB_ACTOR=test VPS_USER=test VPS_HOST=test
  ssh() {
    [[ "$*" == *'docker login ghcr.io'*'--password-stdin'* ]]
    [ "$(cat)" = "$GHCR_TOKEN" ]
  }
  export -f ssh
  command bash -e -o pipefail -c "$auth_script"
)
(
  export VPS_DEPLOY_PATH="$bundle_test_dir/baseline" VPS_USER=test VPS_HOST=test
  export GITHUB_SHA="$(printf 'a%.0s' {1..40})" GITHUB_OUTPUT="$bundle_test_dir/revision.out"
  mkdir -p "$VPS_DEPLOY_PATH"
  ssh() { command bash -s -- "$VPS_DEPLOY_PATH"; }
  git() {
    case "$*" in
      *'branch --show-current') echo main ;;
      *'status --porcelain') : ;;
      *'rev-parse HEAD') echo "$GITHUB_SHA" ;;
      'merge-base --is-ancestor '*) : ;;
      *) return 1 ;;
    esac
  }
  export -f ssh git
  if command bash -e -c "$revision_script" 2> "$bundle_test_dir/baseline.err"; then
    echo 'Missing rollback baseline was incorrectly accepted' >&2; exit 1
  fi
  grep -q 'verified initial digest bootstrap' "$bundle_test_dir/baseline.err"
  mkdir -p "$VPS_DEPLOY_PATH/.runtime-logs/releases"
  touch "$VPS_DEPLOY_PATH/.runtime-logs/releases/current.json" "$VPS_DEPLOY_PATH/.runtime-logs/releases/current.compose.json"
  command bash -e -c "$revision_script"
  grep -q "sha=$GITHUB_SHA" "$GITHUB_OUTPUT"
)
echo "Deployment regression checks passed."
