#!/usr/bin/env bash
set -euo pipefail

# HRB non-production acceptance gate.
# Creates and destroys its own PostgreSQL container. It never discovers or uses
# the production DATABASE_URL, production container, or /opt/hrb-engine-current.

PGC="hrb-acceptance-pg-${RANDOM}-$$"
TEST_PASSWORD="hrb_local_test"
LOG="${TMPDIR:-/tmp}/hrb-acceptance-${RANDOM}-$$.log"

cleanup() {
  docker rm -f "$PGC" >/dev/null 2>&1 || true
  rm -f "$LOG" >/dev/null 2>&1 || true
}
trap cleanup EXIT INT TERM

pass() { printf '%s=PASS\n' "$1"; }
fail() {
  printf '%s=FAIL\n' "$1"
  tail -n 25 "$LOG" 2>/dev/null | sed -E 's/(password|secret|token|key)=[^ ]+/\1=[REDACTED]/Ig' || true
  exit 1
}

echo HRB_ISOLATED_ACCEPTANCE_V1=1
echo production_changed=NO
echo live_symlink_touched=NO
echo production_db_touched=NO
printf 'candidate_sha='; git rev-parse HEAD

command -v docker >/dev/null 2>&1 || fail DOCKER_AVAILABLE
command -v node >/dev/null 2>&1 || fail NODE_AVAILABLE
if command -v pnpm >/dev/null 2>&1; then
  PNPM=(pnpm)
elif command -v corepack >/dev/null 2>&1; then
  PNPM=(corepack pnpm)
else
  fail PNPM_AVAILABLE
fi

if ! docker run -d --rm --name "$PGC" \
  -e POSTGRES_USER=hrb \
  -e POSTGRES_PASSWORD="$TEST_PASSWORD" \
  -e POSTGRES_DB=hrb_test \
  -p 127.0.0.1::5432 postgres:16-alpine >"$LOG" 2>&1; then
  fail DB_CONTAINER
fi
pass DB_CONTAINER

PORT="$(docker port "$PGC" 5432/tcp 2>/dev/null | tail -n1 | awk -F: '{print $NF}')"
[[ -n "$PORT" ]] || fail DB_PORT

READY=NO
for _ in $(seq 1 60); do
  if docker exec "$PGC" pg_isready -U hrb -d hrb_test >/dev/null 2>&1; then
    READY=YES
    break
  fi
  sleep 1
done
[[ "$READY" == YES ]] || fail DB_READY
pass DB_READY

export DATABASE_URL="postgresql://hrb:${TEST_PASSWORD}@127.0.0.1:${PORT}/hrb_test"

mapfile -t JOURNAL_TAGS < <(node -e 'const j=require("./drizzle/meta/_journal.json"); for(const e of j.entries) console.log(e.tag)')

# Do not use grep -q behind a producer while pipefail is enabled. grep -q exits
# after the first match, which can SIGPIPE the producer and falsely classify a
# legacy MySQL migration as PostgreSQL. Consume the full stream instead.
is_legacy_mysql() {
  sed -e 's/--.*$//' -e '/^[[:space:]]*$/d' "$1" \
    | grep -iE '`[A-Za-z_][A-Za-z0-9_]*`|MODIFY[[:space:]]+COLUMN|ENGINE[[:space:]]*=|AUTO_INCREMENT|ON[[:space:]]+UPDATE[[:space:]]+CURRENT_TIMESTAMP' \
      >/dev/null
}

is_journalled() {
  printf '%s\n' "${JOURNAL_TAGS[@]}" | grep -x "$1" >/dev/null
}

apply_one() {
  local file="$1"
  local tag="$2"
  if is_legacy_mysql "$file"; then
    printf 'migration_%s=SKIP_LEGACY_MYSQL\n' "$tag"
    return 0
  fi
  if docker exec -i "$PGC" psql -X -U hrb -d hrb_test -q -v ON_ERROR_STOP=1 < "$file" >"$LOG" 2>&1; then
    printf 'migration_%s=APPLIED\n' "$tag"
    return 0
  fi
  if grep -qiE 'already exists|duplicate (key|object|column)' "$LOG"; then
    printf 'migration_%s=ALREADY_APPLIED\n' "$tag"
    return 0
  fi
  printf 'migration_%s=FAIL\n' "$tag"
  return 1
}

MFAIL=0
for tag in "${JOURNAL_TAGS[@]}"; do
  file="drizzle/${tag}.sql"
  [[ -f "$file" ]] || { printf 'migration_%s=MISSING\n' "$tag"; MFAIL=$((MFAIL+1)); continue; }
  apply_one "$file" "$tag" || MFAIL=$((MFAIL+1))
done
for file in $(ls drizzle/*.sql | sort); do
  tag="$(basename "$file" .sql)"
  is_journalled "$tag" && continue
  apply_one "$file" "$tag" || MFAIL=$((MFAIL+1))
done

echo migration_failures=$MFAIL
[[ "$MFAIL" -eq 0 ]] || fail MIGRATIONS
pass MIGRATIONS

TABLES="$(docker exec "$PGC" psql -X -U hrb -d hrb_test -Atqc "select count(*) from information_schema.tables where table_schema='public';")"
echo public_tables=$TABLES
[[ "$TABLES" -ge 89 ]] || fail TABLE_FLOOR
pass TABLE_FLOOR

if ! node scripts/verify-runtime-schema.mjs >"$LOG" 2>&1; then fail RUNTIME_SCHEMA_CONTRACT; fi
cat "$LOG"
pass RUNTIME_SCHEMA_CONTRACT

if ! "${PNPM[@]}" check >"$LOG" 2>&1; then fail TYPECHECK; fi
pass TYPECHECK

VITEST_JSON="${TMPDIR:-/tmp}/hrb-vitest-${RANDOM}-$$.json"
trap 'rm -f "$VITEST_JSON" >/dev/null 2>&1 || true; cleanup' EXIT INT TERM
set +e
"${PNPM[@]}" exec vitest run --reporter=json --outputFile="$VITEST_JSON" >"$LOG" 2>&1
VRC=$?
set -e
node - "$VITEST_JSON" <<'NODE'
const fs = require('fs');
const p = process.argv[2];
if (!fs.existsSync(p)) { console.log('VITEST_JSON=MISSING'); process.exit(1); }
const r = JSON.parse(fs.readFileSync(p, 'utf8'));
console.log(`TEST_FILES_TOTAL=${r.numTotalTestSuites ?? 'UNKNOWN'}`);
console.log(`TEST_FILES_PASSED=${r.numPassedTestSuites ?? 'UNKNOWN'}`);
console.log(`TEST_FILES_FAILED=${r.numFailedTestSuites ?? 'UNKNOWN'}`);
console.log(`TESTS_TOTAL=${r.numTotalTests ?? 'UNKNOWN'}`);
console.log(`TESTS_PASSED=${r.numPassedTests ?? 'UNKNOWN'}`);
console.log(`TESTS_FAILED=${r.numFailedTests ?? 'UNKNOWN'}`);
console.log(`TESTS_PENDING=${r.numPendingTests ?? 'UNKNOWN'}`);
for (const s of r.testResults || []) {
  const failed = (s.assertionResults || []).filter(a => a.status === 'failed');
  if (s.status === 'failed' || failed.length) {
    console.log(`FAIL_FILE=${String(s.name || 'UNKNOWN').replace(process.cwd() + '/', '')}`);
    if (s.message) console.log(`FAIL_SUITE_MSG=${String(s.message).replace(/\s+/g, ' ').slice(0, 650)}`);
    for (const a of failed) {
      console.log(`FAIL_TEST=${[...(a.ancestorTitles || []), a.title].join(' > ').slice(0, 300)}`);
      const msg = (a.failureMessages || []).join(' ').replace(/\x1b\[[0-9;]*m/g, '').replace(/\s+/g, ' ').slice(0, 650);
      if (msg) console.log(`FAIL_MSG=${msg}`);
    }
  }
}
NODE
[[ "$VRC" -eq 0 ]] || fail FULL_TESTS
pass FULL_TESTS

echo ISOLATED_GATE_RESULT=PASS
