#!/usr/bin/env bash
# Run in the hrb-engine Codex checkout. Never deploy or connect to a real database.
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
repo=halavhrb-core/hrb-engine
branch=hrb-phase3-orchestration
for name in HRB_APP_SCOPE VITE_HRB_APP_SCOPE; do
  [[ "${!name-business}" == business ]] || { echo "Unexpected platform" >&2; exit 1; }
done
export HRB_APP_SCOPE=business VITE_HRB_APP_SCOPE=business
[[ -f apps/business/vitest.config.ts && -f pnpm-lock.yaml ]]
grep -Fq "Canonical repository: $repo" AGENTS.md
grep -Fq "Working branch: $branch" AGENTS.md
# Some managed workspaces omit the remote or present an opaque proxy. Never
# print it. Only report a verified upstream if we can match it independently.
remote=$(git remote get-url origin 2>/dev/null || :)
case "$remote" in
  "https://github.com/$repo"|"https://github.com/$repo.git"|"git@github.com:$repo.git") upstream=matched ;;
  ""|https://git.chatgpt-team.site/*) upstream=verify_in_codex ;;
  *) echo "Unexpected origin" >&2; exit 1 ;;
esac
[[ "$(node -p 'process.versions.node.split(".")[0]')" == 24 ]] || { echo "Select Node 24" >&2; exit 1; }
printf 'scope=business origin=%s revision=%s\n' "$upstream" "$(git rev-parse --verify HEAD)"
[[ -z "${HRB_OWNER_GOOGLE_CLIENT_SECRET:-}" ]] || exit 1
case "${1-}" in
  setup)
    # Setup runs with registry access. No deployment, user, OAuth or DB secrets.
    [[ -z "${DATABASE_URL:-}" && -z "${GOOGLE_CLIENT_SECRET:-}" && -z "${HRB_ELIAS_GOOGLE_CLIENT_SECRET:-}" ]] || exit 1
    [[ "$(corepack pnpm --version)" == 10.4.1 ]]
    corepack pnpm install --frozen-lockfile --prod=false
    ;;
  verify)
    [[ -z "${DATABASE_URL:-}" && "${HRB_ELIAS_TEST_DB:-}" =~ ^postgres(ql)?://([^/@[:space:]]+@)?(localhost|127\.0\.0\.1)(:[0-9]+)?/elias_test$ ]] || {
      echo "Provide an isolated loopback elias_test via HRB_ELIAS_TEST_DB only" >&2; exit 1; }
    node scripts/verify-workflow-startup.mjs
    node scripts/normalize-hrb-branding.mjs --check
    node --test scripts/{verify-workflow-startup,deploy-rollback,verify-postgresql-contract,madar-check-diagnostics}.test.mjs apps/business/elias-delegation/*.test.mjs
    corepack pnpm test:business
    corepack pnpm exec vitest run --config apps/business/vitest.config.ts
    corepack pnpm exec vitest run server/deploy-canonical-migration-coverage.contract.test.ts
    corepack pnpm check
    corepack pnpm build:business
    echo "Local checks finished. Verify the six GitHub runs separately."
    ;;
  *) echo "Usage: bash scripts/madar-codex.sh setup|verify" >&2; exit 2 ;;
esac
