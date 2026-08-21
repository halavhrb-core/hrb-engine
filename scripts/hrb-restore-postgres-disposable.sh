#!/usr/bin/env bash
# Restores an HRB PostgreSQL custom dump only into an explicitly disposable DB.
# It refuses production-like database names and requires an operator confirmation.
set -Eeuo pipefail
umask 077

DUMP_FILE="${1:-}"
TARGET_DB="${2:-}"
: "${HRB_RESTORE_CONFIRM:=}"

[ "$HRB_RESTORE_CONFIRM" = 'DISPOSABLE' ] || { echo 'FAIL=RESTORE_CONFIRMATION_REQUIRED'; exit 64; }
[ -n "$DUMP_FILE" ] && [ -f "$DUMP_FILE" ] || { echo 'FAIL=DUMP_FILE_NOT_FOUND'; exit 65; }
printf '%s' "$TARGET_DB" | grep -Eq '^hrb_restore_[a-z0-9_]+$' || { echo 'FAIL=TARGET_DB_MUST_BE_DISPOSABLE'; exit 65; }
command -v pg_restore >/dev/null 2>&1 || { echo 'FAIL=PG_RESTORE_NOT_AVAILABLE'; exit 69; }
command -v createdb >/dev/null 2>&1 || { echo 'FAIL=CREATEDB_NOT_AVAILABLE'; exit 69; }

# Connection parameters must be supplied by the disposable environment; this
# script never reads or writes the production DATABASE_URL.
: "${PGHOST:?FAIL=PGHOST_REQUIRED}"
: "${PGUSER:?FAIL=PGUSER_REQUIRED}"
: "${PGPASSWORD:?FAIL=PGPASSWORD_REQUIRED}"
MAINTENANCE_DB="${HRB_PG_MAINTENANCE_DB:-postgres}"

# The target must not exist. This avoids replacing an existing database.
# `TARGET_DB` already has a strict disposable-name allow-list above.
# TARGET_DB is limited to ^hrb_restore_[a-z0-9_]+$, so direct SQL quoting
# below cannot introduce an identifier or literal injection.
existing="$(psql -X -d "$MAINTENANCE_DB" -Atqc "SELECT 1 FROM pg_database WHERE datname = '$TARGET_DB';" || true)"
[ "$existing" != '1' ] || { echo 'FAIL=TARGET_DB_ALREADY_EXISTS'; exit 65; }

createdb --maintenance-db="$MAINTENANCE_DB" "$TARGET_DB"
pg_restore --exit-on-error --no-owner --no-privileges --dbname="$TARGET_DB" "$DUMP_FILE"
tables="$(psql -X -d "$TARGET_DB" -Atqc "SELECT count(*) FROM information_schema.tables WHERE table_schema='public' AND table_type='BASE TABLE';")"
printf 'RESTORE=PASS\n'
printf 'RESTORE_TARGET=%s\n' "$TARGET_DB"
printf 'RESTORE_TABLES=%s\n' "$tables"
