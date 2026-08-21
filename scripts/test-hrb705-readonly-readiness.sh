#!/usr/bin/env bash
set -Eeuo pipefail

SCRIPT_DIR=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
ROOT=$(cd -- "$SCRIPT_DIR/.." && pwd)
TMP=$(mktemp -d)
trap 'rm -rf "$TMP"' EXIT

bash "$ROOT/scripts/provision-test-database.sh" > "$TMP/provision.out"
dsn=$(sed -n 's/^DATABASE_URL=//p' "$TMP/provision.out" | tail -1)
[ -n "$dsn" ]
printf 'DATABASE_URL=%s\nPUBLIC_APP_URL=http://hrb705.test.invalid\n' "$dsn" > "$TMP/env"

mkdir -p "$TMP/bin"
cat > "$TMP/bin/systemctl" <<'MOCK'
#!/usr/bin/env bash
case "$1" in
  cat) exit 0 ;;
  is-active) exit 1 ;;
  *) exit 1 ;;
esac
MOCK
cat > "$TMP/bin/docker" <<'MOCK'
#!/usr/bin/env bash
[ "$1" = inspect ] && exit 0
exit 1
MOCK
cat > "$TMP/bin/curl" <<'MOCK'
#!/usr/bin/env bash
output=""
while [ "$#" -gt 0 ]; do
  if [ "$1" = --output ]; then output="$2"; shift 2; continue; fi
  shift
done
printf '{"ok":true,"service":"hrb-engine"}' > "$output"
MOCK
chmod 700 "$TMP/bin/systemctl" "$TMP/bin/docker" "$TMP/bin/curl"

PATH="$TMP/bin:$PATH" HRB_READINESS_ENV_FILE="$TMP/env" \
  bash "$ROOT/scripts/hrb705-readonly-readiness.sh" > "$TMP/receipt"
receipt=$(cat "$TMP/receipt")
printf '%s\n' "$receipt"

grep -qx 'HRB705_SSH=PASS' <<< "$receipt"
grep -qx 'POSTGRES_RUNNING=PASS' <<< "$receipt"
grep -qx 'DB_CONNECTION=PASS' <<< "$receipt"
grep -qx 'INGESTION_TABLES_PRESENT=YES' <<< "$receipt"
grep -qx 'TENANT_ISOLATION_CHECK=PASS' <<< "$receipt"
grep -qx 'API_SMOKE=PASS' <<< "$receipt"
grep -qx 'LIVE_SYNC=NO_DATA_YET' <<< "$receipt"
grep -qx 'ERROR_SUMMARY=NONE' <<< "$receipt"
! grep -Eqi 'postgres(ql)?://|password=|secret=' <<< "$receipt"
printf '%s\n' 'READONLY_READINESS_SCRIPT=PASS'
