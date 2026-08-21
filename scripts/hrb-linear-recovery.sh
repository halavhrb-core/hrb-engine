#!/usr/bin/env bash
# HRB Canonical Recovery — one linear entry point.
# This script never deploys, migrates production, restarts services, or prints secrets.
set -Eeuo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
ACTION="${1:-verify}"
shift || true

usage() {
  cat <<'USAGE'
Usage: scripts/hrb-linear-recovery.sh <action> [arguments]

Actions:
  preflight                   Verify the local source, tools, and safe templates.
  verify                      Run the linear local quality gate (default).
  backup <directory>          Create a PostgreSQL backup through the canonical backup script.
  restore-test <dump> <db>    Restore only into a disposable hrb_restore_* database.
  readiness                   Run the local read-only readiness contract test.
  bundle <directory>          Create a portable source bundle without .env values or database data.

Environment:
  HRB_BACKUP_DATABASE_URL     Required only for backup; never printed.
  HRB_RESTORE_CONFIRM=DISPOSABLE  Required only for restore-test.
USAGE
}

need() { command -v "$1" >/dev/null 2>&1 || { printf 'FAIL=COMMAND_MISSING:%s\n' "$1"; exit 69; }; }

preflight() {
  need git
  need node
  need pnpm
  need tar
  test -f "$ROOT/package.json" || { echo 'FAIL=PACKAGE_JSON_MISSING'; exit 66; }
  test -f "$ROOT/.env.example" || { echo 'FAIL=ENV_TEMPLATE_MISSING'; exit 66; }
  test -f "$ROOT/scripts/hrb-backup-postgres.sh" || { echo 'FAIL=BACKUP_SCRIPT_MISSING'; exit 66; }
  test -f "$ROOT/scripts/hrb-restore-postgres-disposable.sh" || { echo 'FAIL=RESTORE_SCRIPT_MISSING'; exit 66; }
  printf 'SOURCE_SHA=%s\n' "$(git -C "$ROOT" rev-parse HEAD)"
  printf 'SOURCE_BRANCH=%s\n' "$(git -C "$ROOT" branch --show-current)"
  printf 'PREFLIGHT=PASS\n'
}

verify() {
  preflight
  cd "$ROOT"
  pnpm check
  pnpm test --reporter=dot
  pnpm build
  bash scripts/test-production-env-loading.sh
  bash scripts/test-hrb705-readonly-readiness.sh
  printf 'LINEAR_VERIFY=PASS\n'
}

backup() {
  [ "$#" -eq 1 ] || { usage; exit 64; }
  preflight
  cd "$ROOT"
  bash scripts/hrb-backup-postgres.sh "$1"
}

restore_test() {
  [ "$#" -eq 2 ] || { usage; exit 64; }
  preflight
  cd "$ROOT"
  HRB_RESTORE_CONFIRM="${HRB_RESTORE_CONFIRM:-}" \
    bash scripts/hrb-restore-postgres-disposable.sh "$1" "$2"
}

readiness() {
  cd "$ROOT"
  bash scripts/test-hrb705-readonly-readiness.sh
  printf 'READINESS_CONTRACT=PASS\n'
}

bundle() {
  [ "$#" -eq 1 ] || { usage; exit 64; }
  preflight
  need sha256sum
  local out_dir="$1"
  mkdir -p "$out_dir"
  chmod 700 "$out_dir"
  local sha bundle staging manifest
  sha="$(git -C "$ROOT" rev-parse HEAD)"
  staging="$(mktemp -d)"
  trap 'rm -rf "$staging"' RETURN
  git -C "$ROOT" archive --format=tar "$sha" | tar -xf - -C "$staging"
  # Git may track deployment templates. The portable bundle contains only safe examples.
  find "$staging" -type f \( -name '.env' -o -name '.env.*' \) ! -name '.env.example' -delete
  mkdir -p "$staging/recovery"
  manifest="$staging/recovery/RECOVERY_MANIFEST.json"
  cat > "$manifest" <<EOF
{
  "schema": "hrb-recovery-manifest/v1",
  "sourceSha": "$sha",
  "branch": "hrb-phase3-orchestration",
  "containsSecrets": false,
  "containsProductionDatabase": false,
  "entryPoint": "scripts/hrb-linear-recovery.sh",
  "docs": [
    "docs/operations/RECOVERY_SINGLE_SOURCE.md",
    "docs/operations/TRANSFER_PACKAGE.md",
    "docs/operations/N8N_PLATFORM_PLAN.md"
  ]
}
EOF
  bundle="$out_dir/hrb-recovery-${sha:0:12}.tar.gz"
  tar -C "$staging" -czf "$bundle" .
  sha256sum "$bundle" > "$bundle.sha256"
  printf 'RECOVERY_BUNDLE=%s\n' "$bundle"
  printf 'RECOVERY_BUNDLE_SHA256=%s\n' "$(awk '{print $1}' "$bundle.sha256")"
  printf 'RECOVERY_BUNDLE=PASS\n'
}

case "$ACTION" in
  preflight) preflight ;;
  verify) verify ;;
  backup) backup "$@" ;;
  restore-test) restore_test "$@" ;;
  readiness) readiness ;;
  bundle) bundle "$@" ;;
  -h|--help|help) usage ;;
  *) printf 'FAIL=UNKNOWN_ACTION:%s\n' "$ACTION"; usage; exit 64 ;;
esac
