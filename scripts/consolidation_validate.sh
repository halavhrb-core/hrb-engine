#!/usr/bin/env sh
set -eu

ROOT_DIR=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
cd "$ROOT_DIR"

failures=0

fail() {
  printf '%s\n' "ERROR: $1" >&2
  failures=$((failures + 1))
}

pass() {
  printf '%s\n' "OK: $1"
}

required_files='package.json
config/domains.yaml
config/integration-connectors.yaml
config/source-bound-agents.json
config/source-governance.json
database/migrations/001_core_mvp_schema.sql
drizzle/0025_owner_real_data_admission.sql
docs/operations/HRB_OPERATING_SOURCE.md'

for path in $required_files; do
  if [ ! -f "$path" ]; then
    fail "required file is missing: $path"
  fi
done

if [ "$failures" -eq 0 ]; then
  pass "required consolidation files exist"
fi

if ! command -v python3 >/dev/null 2>&1; then
  fail "python3 is required to validate tracked JSON configuration"
else
  if python3 - <<'PY'
import json
from pathlib import Path

files = [Path("package.json"), *sorted(Path("config").glob("*.json"))]
if not files:
    raise SystemExit("no tracked JSON configuration found")

for path in files:
    with path.open("r", encoding="utf-8") as handle:
        json.load(handle)

print(f"validated {len(files)} tracked JSON files")
PY
  then
    pass "tracked JSON configuration is syntactically valid"
  else
    fail "tracked JSON configuration validation failed"
  fi
fi

tracked_env_files=$(git ls-files | grep -E '(^|/)\.env($|\.)' | grep -v -E '(^|/)\.env\.example$' || true)
if [ -n "$tracked_env_files" ]; then
  printf '%s\n' "$tracked_env_files" >&2
  fail "tracked environment files found; inspect and quarantine before migration"
else
  pass "no tracked runtime environment files detected"
fi

suspicious_names=$(git ls-files | grep -E -i '(^|/)(secrets?/.*|id_rsa|id_ed25519|.*\.p12|.*\.pfx|.*\.pem|.*\.key|credentials\.json|service-account.*\.json)$' || true)
if [ -n "$suspicious_names" ]; then
  printf '%s\n' "$suspicious_names" >&2
  fail "files with secret-bearing names are tracked"
else
  pass "no tracked files with common secret-bearing names detected"
fi

secret_scan_file=$(mktemp /tmp/hrb-secret-scan.XXXXXX)
trap 'rm -f "$secret_scan_file"' EXIT HUP INT TERM

# Documentation is part of the tracked attack surface: incident notes and handoff
# files must not become an escape hatch for copied credentials.
if git grep -I -n -E '(-----BEGIN (RSA |EC |OPENSSH |ENCRYPTED )?PRIVATE KEY-----|AKIA[0-9A-Z]{16}|gh[pousr]_[A-Za-z0-9_]{30,}|sk-[A-Za-z0-9]{20,})' -- ':!scripts/consolidation_validate.sh' ':!server/smartEdge/agent.ts' ':!*.test.ts' ':!tests/**' ':!*.example' >"$secret_scan_file" 2>/dev/null; then
  # Report locations only; never copy candidate credentials into CI logs.
  cut -d: -f1,2 "$secret_scan_file" >&2
  fail "possible secret material detected"
else
  pass "no common secret signatures detected in tracked files"
fi

mock_scan_file=$(mktemp /tmp/hrb-mock-scan.XXXXXX)
trap 'rm -f "$secret_scan_file" "$mock_scan_file"' EXIT HUP INT TERM

if git grep -I -n -E '(mockData|mockDB|sampleVehicles|initialVehicles|DEMO_USERS)' -- app server client/src ':!*.test.ts' >"$mock_scan_file" 2>/dev/null; then
  cat "$mock_scan_file" >&2
  fail "possible mock data found in target runtime paths"
else
  pass "no known mock-data markers detected in target runtime paths"
fi

if [ "$failures" -ne 0 ]; then
  printf '%s\n' "Consolidation validation failed with $failures issue(s)." >&2
  exit 1
fi

printf '%s\n' "Consolidation validation passed."
