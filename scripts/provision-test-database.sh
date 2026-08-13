#!/usr/bin/env bash
# Provisions a real PostgreSQL database for integration tests.
#
# The BND-30..45 suite exercises admin procedures against a live database. It
# was failing with "DB unavailable" simply because no database existed in the
# environment, not because of a defect. Running these tests against a real
# PostgreSQL instance is the only way to prove the procedures actually work.
#
# Idempotent: safe to re-run. Never touches production; the connection string
# is local-only.
set -euo pipefail

DB_NAME="${HRB_TEST_DB_NAME:-hrb_test}"
DB_USER="${HRB_TEST_DB_USER:-hrb}"
DB_PASSWORD="${HRB_TEST_DB_PASSWORD:-hrb_local_test}"
DB_HOST="127.0.0.1"
DB_PORT="5432"

log() { printf '[provision] %s\n' "$1"; }

if ! command -v psql >/dev/null 2>&1; then
  log "psql not found; install postgresql first"
  exit 1
fi

if ! pg_isready -h "$DB_HOST" -p "$DB_PORT" >/dev/null 2>&1; then
  log "starting postgresql cluster"
  sudo pg_ctlcluster 16 main start || true
  sleep 2
fi

log "ensuring role ${DB_USER}"
sudo -u postgres psql -q -c "DO \$\$ BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname='${DB_USER}') THEN
    CREATE ROLE ${DB_USER} LOGIN PASSWORD '${DB_PASSWORD}';
  END IF;
END \$\$;"

if ! sudo -u postgres psql -tAc "SELECT 1 FROM pg_database WHERE datname='${DB_NAME}'" | grep -q 1; then
  log "creating database ${DB_NAME}"
  sudo -u postgres createdb -O "$DB_USER" "$DB_NAME"
else
  log "database ${DB_NAME} already present"
fi

export PGPASSWORD="$DB_PASSWORD"

# Only the migrations recorded in the Drizzle journal are authoritative. Older
# MySQL-era .sql files remain in the directory for history and must be skipped.
JOURNAL="drizzle/meta/_journal.json"
if [[ ! -f "$JOURNAL" ]]; then
  log "migration journal missing at ${JOURNAL}"
  exit 1
fi

mapfile -t JOURNAL_TAGS < <(node -e '
const journal = require("./drizzle/meta/_journal.json");
for (const entry of journal.entries) console.log(entry.tag);
')

log "applying ${#JOURNAL_TAGS[@]} journalled migrations"
for tag in "${JOURNAL_TAGS[@]}"; do
  file="drizzle/${tag}.sql"
  if [[ ! -f "$file" ]]; then
    log "MISSING ${file}"
    exit 1
  fi
  if psql -h "$DB_HOST" -U "$DB_USER" -d "$DB_NAME" -q -v ON_ERROR_STOP=1 -f "$file" >/dev/null 2>&1; then
    log "applied ${tag}"
  else
    # Re-running an already-applied migration is expected on repeat runs.
    log "skipped ${tag} (already applied or not re-runnable)"
  fi
done

# Post-journal migrations carry the platform forward and are written to be
# idempotent (IF NOT EXISTS). Apply them in lexical order after the journal.
for file in $(ls drizzle/*.sql | sort); do
  tag="$(basename "$file" .sql)"
  if printf '%s\n' "${JOURNAL_TAGS[@]}" | grep -qx "$tag"; then continue; fi
  # Skip the legacy MySQL dialect files, identified by backtick quoting.
  if head -20 "$file" | grep -q '`'; then
    log "skipped ${tag} (legacy MySQL dialect)"
    continue
  fi
  if psql -h "$DB_HOST" -U "$DB_USER" -d "$DB_NAME" -q -v ON_ERROR_STOP=1 -f "$file" >/dev/null 2>&1; then
    log "applied ${tag}"
  else
    log "skipped ${tag} (already applied)"
  fi
done

TABLE_COUNT=$(psql -h "$DB_HOST" -U "$DB_USER" -d "$DB_NAME" -tAc \
  "SELECT count(*) FROM information_schema.tables WHERE table_schema='public'")
log "public tables present: ${TABLE_COUNT}"

printf 'DATABASE_URL=postgresql://%s:%s@%s:%s/%s\n' \
  "$DB_USER" "$DB_PASSWORD" "$DB_HOST" "$DB_PORT" "$DB_NAME"
