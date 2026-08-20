#!/usr/bin/env bash
set -Eeuo pipefail

# Quota-independent canonical deploy entrypoint for a trusted SSH runner.
# It never accepts a release path from the caller and never prints secrets.
# The only supported branch is hrb-phase3-orchestration.

REPO=/opt/hrb-engine
BRANCH=hrb-phase3-orchestration
RELEASES=/opt/hrb-engine-releases
EXPECTED_SHA="${EXPECTED_SHA:-}"

[ -d "$REPO/.git" ] || { echo 'FAIL=CANONICAL_REPO_MISSING'; exit 65; }
git -C "$REPO" fetch origin "$BRANCH" --quiet
REMOTE_SHA="$(git -C "$REPO" rev-parse "origin/$BRANCH")"

if [ -n "$EXPECTED_SHA" ] && [ "$REMOTE_SHA" != "$EXPECTED_SHA" ]; then
  echo "FAIL=EXPECTED_SHA_MISMATCH:$EXPECTED_SHA:$REMOTE_SHA"
  exit 65
fi

RELEASE="$RELEASES/$REMOTE_SHA"
mkdir -p "$RELEASES"
if [ ! -e "$RELEASE/.git" ] && [ ! -f "$RELEASE/.git" ]; then
  rm -rf -- "$RELEASE"
  git -C "$REPO" worktree add --detach "$RELEASE" "$REMOTE_SHA" >/dev/null
fi

cd "$RELEASE"
HEAD_SHA="$(git rev-parse HEAD)"
[ "$HEAD_SHA" = "$REMOTE_SHA" ] || { echo "FAIL=RELEASE_SHA_MISMATCH:$HEAD_SHA:$REMOTE_SHA"; exit 65; }

echo "CANONICAL_REMOTE_SHA=$REMOTE_SHA"
echo 'DEPLOY_ENTRYPOINT=SSH_FALLBACK'
exec bash scripts/deploy-canonical-safe.sh
