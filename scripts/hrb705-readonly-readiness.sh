#!/usr/bin/env bash
# HRB705 manual live-readiness probe.
#
# This script is intended to run *on HRB705* through an already authenticated
# shell. It never deploys, migrates, restarts a service, writes a database row,
# prints DATABASE_URL, or prints another secret. PostgreSQL checks run inside a
# READ ONLY transaction with a five-second statement timeout.
set -Eeuo pipefail
umask 077

if [ -n "${HRB_READINESS_ENV_FILE:-}" ]; then
  ENV_FILES=("$HRB_READINESS_ENV_FILE")
else
  ENV_FILES=(
    /etc/hrb/hrb-platform-canonical.env
    /etc/hrb/env.production
    /root/.hrb-link-secrets
    /etc/hrb/hrb-external-services.env
    /etc/environment
  )
fi

read_env() {
  local name="$1" line value file
  for file in "${ENV_FILES[@]}"; do
    [ -f "$file" ] || continue
    line="$(grep -E "^[[:space:]]*(export[[:space:]]+)?${name}=" "$file" 2>/dev/null | tail -n1 || true)"
    [ -n "$line" ] || continue
    value="$(printf '%s' "$line" | sed -E 's/^[[:space:]]*(export[[:space:]]+)?[^=]+=//')"
    if [[ "$value" == \"*\" ]] || [[ "$value" == \'*\' ]]; then
      value="${value:1:${#value}-2}"
    fi
    [ -n "$value" ] || continue
    printf '%s' "$value"
    return 0
  done
  return 1
}

status_pass_or_fail() {
  if "$@" >/dev/null 2>&1; then printf 'PASS'; else printf 'FAIL'; fi
}

HRB705_SSH=FAIL
POSTGRES_RUNNING=FAIL
DB_CONNECTION=BLOCKED
DB_TABLES=N/A
INGESTION_TABLES_PRESENT=NO
INTAKE_BATCHES_COUNT=N/A
STAGING_ROWS_COUNT=N/A
RECONCILIATION_COUNT=N/A
TENANT_ISOLATION_CHECK=NOT_RUN
API_SMOKE=FAIL
LIVE_SYNC=BLOCKED
ERROR_SUMMARY=NONE

# A direct, authenticated execution on the server is the only claim made here.
# Ensure HRB system services are present before treating the host as HRB705.
if systemctl cat hrb-platform >/dev/null 2>&1; then
  HRB705_SSH=PASS
else
  ERROR_SUMMARY=HRB_PLATFORM_SERVICE_MISSING
fi

if systemctl is-active --quiet postgresql || docker inspect hrb-postgres >/dev/null 2>&1; then
  POSTGRES_RUNNING=PASS
fi

DATABASE_URL="$(read_env DATABASE_URL || true)"
PUBLIC_APP_URL="$(read_env PUBLIC_APP_URL || true)"
[ -n "$PUBLIC_APP_URL" ] || PUBLIC_APP_URL="https://hrb.it.com"

if ! command -v psql >/dev/null 2>&1; then
  ERROR_SUMMARY=PSQL_NOT_AVAILABLE
elif ! printf '%s' "$DATABASE_URL" | grep -Eq '^postgres(ql)?://'; then
  ERROR_SUMMARY=DATABASE_URL_NOT_READY
else
  # `PGOPTIONS` makes every query read-only even if a future edit accidentally
  # omits BEGIN READ ONLY. The explicit transaction is kept as a second guard.
  psql_readonly() {
    PGOPTIONS='-c default_transaction_read_only=on -c statement_timeout=5000' \
      psql "$DATABASE_URL" -X -q -v ON_ERROR_STOP=1 -Atc "BEGIN READ ONLY; $1; COMMIT;"
  }

  if psql_readonly 'SELECT 1;' >/dev/null 2>&1; then
    DB_CONNECTION=PASS
    schema_count="$(psql_readonly "SELECT count(*) FROM information_schema.tables WHERE table_schema='public' AND table_type='BASE TABLE';" 2>/dev/null || true)"
    DB_TABLES="${schema_count:-N/A}"

    ingestion_table_count="$(psql_readonly "SELECT count(*) FROM information_schema.tables WHERE table_schema='public' AND table_name IN ('intake_batches','intake_staging_records','intake_reconciliation_runs');" 2>/dev/null || true)"
    if [ "${ingestion_table_count:-0}" = '3' ]; then
      INGESTION_TABLES_PRESENT=YES
      aggregate="$(psql_readonly "
        SELECT concat_ws('|',
          (SELECT count(*) FROM intake_batches),
          (SELECT count(*) FROM intake_staging_records),
          (SELECT count(*) FROM intake_reconciliation_runs),
          (SELECT count(*) FROM intake_batches WHERE tenant_id IS NULL OR btrim(tenant_id) = '') +
          (SELECT count(*) FROM intake_staging_records WHERE tenant_id IS NULL OR btrim(tenant_id) = '') +
          (SELECT count(*) FROM intake_reconciliation_runs WHERE tenant_id IS NULL OR btrim(tenant_id) = '')
        );" 2>/dev/null || true)"
      IFS='|' read -r INTAKE_BATCHES_COUNT STAGING_ROWS_COUNT RECONCILIATION_COUNT unscoped_rows <<< "${aggregate:-|||}"
      if [ "${unscoped_rows:-unknown}" = '0' ]; then
        TENANT_ISOLATION_CHECK=PASS
      else
        TENANT_ISOLATION_CHECK=FAIL
      fi

      if [ "$TENANT_ISOLATION_CHECK" = PASS ] && [ "${INTAKE_BATCHES_COUNT:-0}" -gt 0 ] && [ "${STAGING_ROWS_COUNT:-0}" -gt 0 ] && [ "${RECONCILIATION_COUNT:-0}" -gt 0 ]; then
        LIVE_SYNC=VERIFIED
      elif [ "$TENANT_ISOLATION_CHECK" = PASS ]; then
        LIVE_SYNC=NO_DATA_YET
      else
        LIVE_SYNC=BLOCKED
      fi
    else
      ERROR_SUMMARY=INGESTION_TABLES_MISSING
    fi
  else
    ERROR_SUMMARY=DATABASE_READ_ONLY_CHECK_FAILED
  fi
fi

health_body="$(mktemp)"
trap 'rm -f "$health_body"' EXIT
if curl --fail --silent --show-error --max-time 8 --output "$health_body" "$PUBLIC_APP_URL/api/health" 2>/dev/null && grep -Eq '"ok"[[:space:]]*:[[:space:]]*true' "$health_body"; then
  API_SMOKE=PASS
fi

printf 'HRB705_SSH=%s\n' "$HRB705_SSH"
printf 'POSTGRES_RUNNING=%s\n' "$POSTGRES_RUNNING"
printf 'DB_CONNECTION=%s\n' "$DB_CONNECTION"
printf 'DB_TABLES=%s\n' "$DB_TABLES"
printf 'INGESTION_TABLES_PRESENT=%s\n' "$INGESTION_TABLES_PRESENT"
printf 'INTAKE_BATCHES_COUNT=%s\n' "$INTAKE_BATCHES_COUNT"
printf 'STAGING_ROWS_COUNT=%s\n' "$STAGING_ROWS_COUNT"
printf 'RECONCILIATION_COUNT=%s\n' "$RECONCILIATION_COUNT"
printf 'TENANT_ISOLATION_CHECK=%s\n' "$TENANT_ISOLATION_CHECK"
printf 'API_SMOKE=%s\n' "$API_SMOKE"
printf 'LIVE_SYNC=%s\n' "$LIVE_SYNC"
printf 'ERROR_SUMMARY=%s\n' "$ERROR_SUMMARY"
