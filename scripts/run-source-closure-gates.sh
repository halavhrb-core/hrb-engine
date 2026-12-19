#!/usr/bin/env bash
set -uo pipefail
cd "$(dirname "$0")/.." || exit 1
log="${HRB_GATE_LOG:-${TMPDIR:-/tmp}/hrb_source_closure_full_gates.log}"
if ! : > "$log"; then
  printf 'Cannot write gate log: %s\n' "$log" >&2
  exit 1
fi
failures=0
run() {
  local label="$1"
  shift
  printf '=== %s ===\n' "$label" | tee -a "$log"
  local code=0
  if "$@" >> "$log" 2>&1; then
    code=0
  else
    code=$?
    failures=1
  fi
  printf '%s_exit=%s\n' "$label" "$code" | tee -a "$log"
}
run CHECK pnpm check
run TARGETED pnpm vitest run server/flexible-onboarding.contract.test.ts server/onboarding-schema-integrity.contract.test.ts server/onboarding-schema-integrity.db.test.ts server/routers/ingestion-core.contracts.db.test.ts server/routers/ingestion-core.db.test.ts server/routers/ingestion-core.volume.db.test.ts
run FULL_TEST pnpm test
run BUILD pnpm build
run POSTGRES_CONTRACT node scripts/verify-postgresql-contract.mjs
run MIGRATION_STATIC node scripts/verify-0042-static.mjs
run DIFF_CHECK git diff --check
cat "$log"
exit "$failures"
