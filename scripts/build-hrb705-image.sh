#!/usr/bin/env bash
# Default: local Docker build. Only explicit submission modes call Google Cloud.
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
branch=hrb-phase3-orchestration
[[ "${VITE_HRB_APP_SCOPE-business}" == business ]] || exit 2
case "${1:-}" in
  "") mode=local ;;
  --verify-archive) mode=verify ;;
  --publish-doha)
    mode=doha
    [[ $# == 2 && "$2" =~ ^[a-f0-9]{40}$ ]] || {
      echo "Expected --publish-doha APPROVED_COMMIT_SHA" >&2; exit 2;
    }
    [[ "$(git remote get-url origin)" =~ ^(https://github\.com/|git@github\.com:)halavhrb-core/hrb-engine(\.git)?$ ]] || exit 1
    [[ "$(git rev-parse HEAD)" == "$2" && "$(git symbolic-ref --short HEAD)" == "$branch" ]] || exit 1
    [[ -z "$(git status --porcelain --untracked-files=no)" ]] || { echo "Tracked changes present"; exit 1; }
    ;;
  --submit-dammam)
    mode=submit
    [[ $# == 2 && "$2" =~ ^[a-z][a-z0-9-]{4,28}[a-z0-9]$ ]] || {
      echo "Expected --submit-dammam PROJECT_ID" >&2; exit 2;
    }
    [[ "$(git remote get-url origin)" =~ ^(https://github\.com/|git@github\.com:)halavhrb-core/hrb-engine(\.git)?$ ]] || {
      echo "Expected the canonical hrb-engine origin" >&2; exit 1;
    }
    ;;
  *) echo "Usage: $0 [--verify-archive | --submit-dammam PROJECT_ID | --publish-doha APPROVED_COMMIT_SHA]" >&2; exit 2 ;;
esac
sha=$(git rev-parse --verify 'HEAD^{commit}')
tracking=$(git rev-parse --verify "refs/remotes/origin/$branch^{commit}")
[[ "$sha" =~ ^[0-9a-f]{40}$ && "$tracking" =~ ^[0-9a-f]{40}$ ]] || exit 1

# Do not send the working directory, .git, credentials or unrelated evidence to a builder.
tmp=$(mktemp -d)
trap 'rm -rf -- "$tmp"' EXIT
git archive "$sha" -- \
  Dockerfile.hrb705 .dockerignore .npmrc pnpm-lock.yaml pnpm-workspace.yaml package.json \
  patches apps/business vite.config.ts tsconfig.json tsconfig.node.json client server shared drizzle AGENTS.md \
  config/source-governance.json config/source-bound-agents.json config/domains.yaml config/market-sources.json \
  docs/operations/OWNER_PLATFORM_STATE.md docs/operations/CURRENT_STATE.md \
  docs/operations/HRB_OPERATING_SOURCE.md docs/operations/TASK_LEDGER.json \
  docs/compliance/SAUDI_REAL_DATA_GO_LIVE_GATE.md docs/integrations/ACCOUNTING_INTEGRATION_CONTRACT.md \
  docs/architecture/HRB_INTELLIGENCE_LAYER.md scripts/build-smart-edge.mjs \
  scripts/package-hrb-sources.mjs scripts/package-hrb-sources.test.mjs scripts/test-hrb-source-reads.mjs \
  scripts/package-hrb-missions.mjs \
  scripts/preflight-hrb705.mjs scripts/preflight-hrb705.test.mjs cloudbuild.yaml | tar -xf - -C "$tmp"
if [[ -n "$(find "$tmp" \( -type l -o -name '.env*' -o -name '*.pem' -o -name '*.key' -o -name '.npmrc' ! -path "$tmp/.npmrc" \) -print -quit)" ]] ||
   grep -Evq '^((legacy-peer-deps|optional|audit|fund)=(true|false))?[[:space:]]*$' "$tmp/.npmrc"; then
  echo "Unexpected credential file, link or npm setting in release inputs" >&2; exit 1
fi
# The canonical reference is an independent value, even for a PR rehearsal.
printf '%s\n' "$tracking" > "$tmp/hrb-canonical-ref"
printf '%s\n' "$sha" > "$tmp/hrb-source-sha"
(
  cd "$tmp"
  node --test scripts/package-hrb-sources.test.mjs scripts/preflight-hrb705.test.mjs
)
printf 'HRB_COMMIT=%s CANONICAL_SHA=%s\n' "$sha" "$tracking"
if [[ "$mode" == verify ]]; then
  (cd "$tmp" && node scripts/package-hrb-sources.mjs && node scripts/package-hrb-missions.mjs &&
    node scripts/test-hrb-source-reads.mjs)
  exit 0
fi
upstream=$(git ls-remote --exit-code origin "refs/heads/$branch" | cut -f1)
[[ "$upstream" == "$tracking" ]] || { echo "Refresh the canonical tracking ref first" >&2; exit 1; }
if [[ "$mode" == doha ]]; then
  [[ "$sha" == "$upstream" && "$sha" == "$2" ]] || exit 1
  node "$tmp/apps/business/release-doha.mjs" "$tmp" "$sha"
elif [[ "$mode" == submit ]]; then
  [[ "$sha" == "$upstream" && "$(git symbolic-ref --short HEAD)" == "$branch" ]] || {
    echo "Only the current canonical branch head may be submitted" >&2; exit 1;
  }
  gcloud builds submit "$tmp" --config="$tmp/cloudbuild.yaml" --project="$2" --region=me-central2 \
    --substitutions="_HRB_SHA=$sha" --default-buckets-behavior=regional-user-owned-bucket
else
  docker build --platform linux/amd64 --file "$tmp/Dockerfile.hrb705" --build-arg "HRB_COMMIT=$sha" --build-arg "VITE_HRB_APP_SCOPE=business" --tag "hrb705:$sha" "$tmp"
fi
