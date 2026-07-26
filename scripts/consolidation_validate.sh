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

required_files='governance/MASTER_REPOSITORY_POLICY.md
governance/CONSOLIDATION_LEDGER.md
docs/ARCHITECTURE.md
docs/PLATFORMS_GUIDE.md
docs/CUSTOMER_SERVICE_PORTAL.md
docs/REPOSITORY_MIGRATION_PLAN.md
core/contracts/customer_access_grant.schema.json
core/contracts/service_request.schema.json
core/contracts/platform_module_manifest.schema.json
platforms/README.md'

for path in $required_files; do
  if [ ! -f "$path" ]; then
    fail "required file is missing: $path"
  fi
done

if [ "$failures" -eq 0 ]; then
  pass "required consolidation files exist"
fi

if ! command -v python3 >/dev/null 2>&1; then
  fail "python3 is required to validate JSON contracts"
else
  if python3 - <<'PY'
import json
from pathlib import Path

files = sorted(Path("core/contracts").glob("*.json"))
files += sorted(Path("platforms").glob("*/platform.json"))
if not files:
    raise SystemExit("no JSON contracts or platform manifests found")

platform_keys = {}
for path in files:
    with path.open("r", encoding="utf-8") as handle:
        data = json.load(handle)

    if path.name == "platform.json":
        key = data.get("platform_key")
        if not key:
            raise SystemExit(f"missing platform_key in {path}")
        if key != path.parent.name:
            raise SystemExit(
                f"platform_key {key!r} does not match folder {path.parent.name!r}"
            )
        if key in platform_keys:
            raise SystemExit(
                f"duplicate platform_key {key!r}: {platform_keys[key]} and {path}"
            )
        platform_keys[key] = str(path)

        status = data.get("status")
        rollback = data.get("rollback_plan_ref")
        if status == "active" and not rollback:
            raise SystemExit(f"active platform has no rollback_plan_ref: {path}")

        tests = data.get("acceptance_tests") or []
        if not tests:
            raise SystemExit(f"platform has no acceptance tests: {path}")

print(f"validated {len(files)} JSON files and {len(platform_keys)} platform manifests")
PY
  then
    pass "JSON contracts and platform manifests are syntactically valid"
  else
    fail "JSON contract or platform manifest validation failed"
  fi
fi

tracked_env_files=$(git ls-files | grep -E '(^|/)\.env($|\.)' | grep -v -E '(^|/)\.env\.example$' || true)
if [ -n "$tracked_env_files" ]; then
  printf '%s\n' "$tracked_env_files" >&2
  fail "tracked environment files found; inspect and quarantine before migration"
else
  pass "no tracked runtime environment files detected"
fi

suspicious_names=$(git ls-files | grep -E -i '(^|/)(id_rsa|id_ed25519|.*\.p12|.*\.pfx|.*\.pem|.*\.key|credentials\.json|service-account.*\.json)$' || true)
if [ -n "$suspicious_names" ]; then
  printf '%s\n' "$suspicious_names" >&2
  fail "files with secret-bearing names are tracked"
else
  pass "no tracked files with common secret-bearing names detected"
fi

if git grep -I -n -E '(BEGIN (RSA |EC |OPENSSH )?PRIVATE KEY|AKIA[0-9A-Z]{16}|gh[pousr]_[A-Za-z0-9_]{30,}|sk-[A-Za-z0-9]{20,})' -- ':!scripts/consolidation_validate.sh' ':!*.md' ':!*.example' >/tmp/hrb-secret-scan.txt 2>/dev/null; then
  cat /tmp/hrb-secret-scan.txt >&2
  rm -f /tmp/hrb-secret-scan.txt
  fail "possible secret material detected"
else
  rm -f /tmp/hrb-secret-scan.txt
  pass "no common secret signatures detected in tracked code"
fi

scan_paths='platforms'
if [ -d engine ]; then
  scan_paths="$scan_paths engine"
fi

if git grep -I -n -E '(mockData|mockDB|sampleVehicles|initialVehicles|DEMO)' -- $scan_paths >/tmp/hrb-mock-scan.txt 2>/dev/null; then
  cat /tmp/hrb-mock-scan.txt >&2
  rm -f /tmp/hrb-mock-scan.txt
  fail "possible mock data found in target runtime paths"
else
  rm -f /tmp/hrb-mock-scan.txt
  pass "no known mock-data markers detected in target runtime paths"
fi

if [ "$failures" -ne 0 ]; then
  printf '%s\n' "Consolidation validation failed with $failures issue(s)." >&2
  exit 1
fi

printf '%s\n' "Consolidation validation passed."
