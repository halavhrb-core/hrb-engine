#!/usr/bin/env bash
# Package only committed inputs. No push, credentials, or production cutover.
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
branch=hrb-phase3-orchestration
sha=$(git rev-parse --verify HEAD)
tracking=$(git rev-parse --verify "refs/remotes/origin/$branch")
upstream=$(git ls-remote --exit-code origin "refs/heads/$branch" | cut -f1)
[[ "$upstream" == "$tracking" ]] || { echo "Refresh the canonical tracking ref first" >&2; exit 1; }
tmp=$(mktemp -d)
trap 'rm -rf -- "$tmp"' EXIT
# Use the real remote snapshot even for a review build. /ready must reject drift.
git archive "$sha" -- Dockerfile.hrb705 .dockerignore .npmrc pnpm-lock.yaml pnpm-workspace.yaml package.json patches vite.config.ts tsconfig.json tsconfig.node.json client server shared drizzle AGENTS.md config/source-governance.json config/source-bound-agents.json config/domains.yaml docs/operations docs/compliance docs/integrations docs/architecture scripts/build-smart-edge.mjs scripts/package-hrb-sources.mjs scripts/package-hrb-sources.test.mjs scripts/test-hrb-source-reads.mjs | tar -xf - -C "$tmp"
printf '%s\n' "$tracking" > "$tmp/hrb-canonical-ref"
docker build --platform linux/amd64 --file "$tmp/Dockerfile.hrb705" --build-arg "HRB_COMMIT=$sha" --tag "hrb705:$sha" "$tmp"
