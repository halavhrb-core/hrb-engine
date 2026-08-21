#!/usr/bin/env bash
# Deterministic scheduled recovery verification for a trusted host.
# Intended for system cron on the replacement host; it never deploys or touches production data.
set -Eeuo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
STATE_DIR="${HRB_RECOVERY_STATE_DIR:-/var/lib/hrb-recovery}"
LOG_DIR="${HRB_RECOVERY_LOG_DIR:-/var/log/hrb-recovery}"
MODE="${HRB_SCHEDULE_MODE:-verify}" # verify or bundle

mkdir -p "$STATE_DIR" "$LOG_DIR"
chmod 700 "$STATE_DIR" "$LOG_DIR"
exec 9>"$STATE_DIR/recovery.lock"
flock -n 9 || { printf 'SCHEDULED_RECOVERY=SKIPPED_ALREADY_RUNNING\n'; exit 0; }

stamp="$(date -u +%Y%m%dT%H%M%SZ)"
log="$LOG_DIR/recovery-${stamp}.log"

case "$MODE" in
  verify)
    bash "$ROOT/scripts/hrb-linear-recovery.sh" verify 2>&1 | tee "$log"
    ;;
  bundle)
    bundle_dir="$STATE_DIR/bundles"
    mkdir -p "$bundle_dir"
    chmod 700 "$bundle_dir"
    bash "$ROOT/scripts/hrb-linear-recovery.sh" bundle "$bundle_dir" 2>&1 | tee "$log"
    ;;
  *)
    printf 'FAIL=UNKNOWN_SCHEDULE_MODE:%s\n' "$MODE" | tee "$log"
    exit 64
    ;;
esac

printf 'SCHEDULED_RECOVERY=PASS\n' | tee -a "$log"
