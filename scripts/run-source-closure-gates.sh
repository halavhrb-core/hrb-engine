#!/usr/bin/env bash
set +e
cd "$(dirname "$0")/.." || exit 1
log="/home/ubuntu/hrb_source_closure_full_gates.log"
: > "$log"
run() {
  local label="$1"
  shift
  echo "=== ${label} ===" | tee -a "$log"
  "$@" >> "$log" 2>&1
  local code=$?
  echo "${label}_exit=${code}" | tee -a "$log"
}
run CHECK pnpm check
run TARGETED pnpm vitest run server/flexible-onboarding.contract.test.ts server/onboarding-schema-integrity.contract.test.ts server/onboarding-schema-integrity.db.test.ts server/routers/ingestion-core.contracts.db.test.ts server/routers/ingestion-core.db.test.ts server/routers/ingestion-core.volume.db.test.ts
run FULL_TEST pnpm test
run BUILD pnpm build
run POSTGRES_CONTRACT node scripts/verify-postgresql-contract.mjs
run MIGRATION_STATIC node scripts/verify-0042-static.mjs
run DIFF_CHECK git diff --check
cat "$log"
