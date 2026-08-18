#!/usr/bin/env bash
# Provisions a real PostgreSQL database for integration tests.
#
# The BND-30..45 suite exercises admin procedures against a live database. It was
# failing with "DB unavailable" simply because no database existed in the
# environment, not because of a defect. Running these tests against a real
# PostgreSQL instance is the only way to prove the procedures actually work.
#
# Two environments are supported without changing the invocation:
#
#   local sandbox  a cluster may need starting, and the role and database may
#                  need creating, which requires the postgres superuser
#   CI             PostgreSQL arrives as a service container that already has the
#                  role and database, and no sudo or superuser access exists
#
# The script therefore attempts privileged setup only when it is both needed and
# possible, and otherwise proceeds directly to applying migrations.
#
# Why not `drizzle-kit migrate`: the journal records only 2 migrations, which
# create 20 tables. The platform's later migrations are unjournalled and add 29
# more (tenants, audit_trail, consent_events, source_registry, ...). Applying the
# journal alone would leave the suite testing a partial schema.
#
# Idempotent: safe to re-run. Local-only connection string; never touches
# production.
set -euo pipefail

DB_NAME="${HRB_TEST_DB_NAME:-hrb_test}"
DB_USER="${HRB_TEST_DB_USER:-hrb}"
DB_PASSWORD="${HRB_TEST_DB_PASSWORD:-hrb_local_test}"
DB_HOST="${HRB_TEST_DB_HOST:-127.0.0.1}"
DB_PORT="${HRB_TEST_DB_PORT:-5432}"

log() { printf '[provision] %s\n' "$1"; }

if ! command -v psql >/dev/null 2>&1; then
  log "psql not found; install the postgresql client first"
  exit 1
fi

# Can this environment act as the postgres superuser locally?
superuser_available() {
  command -v sudo >/dev/null 2>&1 && sudo -n -u postgres psql -tAc 'SELECT 1' >/dev/null 2>&1
}

if ! pg_isready -h "$DB_HOST" -p "$DB_PORT" >/dev/null 2>&1; then
  if superuser_available || command -v pg_ctlcluster >/dev/null 2>&1; then
    log "starting local postgresql cluster"
    sudo pg_ctlcluster 16 main start >/dev/null 2>&1 || true
  fi
  for _ in $(seq 1 30); do
    pg_isready -h "$DB_HOST" -p "$DB_PORT" >/dev/null 2>&1 && break
    sleep 1
  done
fi

if ! pg_isready -h "$DB_HOST" -p "$DB_PORT" >/dev/null 2>&1; then
  log "no PostgreSQL is reachable at ${DB_HOST}:${DB_PORT}"
  exit 1
fi

export PGPASSWORD="$DB_PASSWORD"

# Does the target role already work? In CI the service container creates it.
if psql -h "$DB_HOST" -p "$DB_PORT" -U "$DB_USER" -d "$DB_NAME" -tAc 'SELECT 1' >/dev/null 2>&1; then
  log "role ${DB_USER} and database ${DB_NAME} already usable"
elif superuser_available; then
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
else
  log "cannot reach ${DB_NAME} as ${DB_USER}, and no superuser access is available"
  exit 1
fi

JOURNAL="drizzle/meta/_journal.json"
if [[ ! -f "$JOURNAL" ]]; then
  log "migration journal missing at ${JOURNAL}"
  exit 1
fi

mapfile -t JOURNAL_TAGS < <(node -e '
const journal = require("./drizzle/meta/_journal.json");
for (const entry of journal.entries) console.log(entry.tag);
')

apply() {
  # Capture output instead of discarding it. Sending both streams to /dev/null
  # made a genuine failure indistinguishable from a re-run, and the caller then
  # relabelled every real error as "already applied" and exited 0. That is how
  # 0007_sector_operations_foundation silently never ran: the database came up 25
  # tables short, spare_parts and grocery_items did not exist, and the router's
  # correct queries failed at runtime with 42703 in front of the user.
  APPLY_OUTPUT="$(psql -h "$DB_HOST" -p "$DB_PORT" -U "$DB_USER" -d "$DB_NAME" \
    -q -v ON_ERROR_STOP=1 -f "$1" 2>&1)"
}

# A migration that fails ONLY because its objects already exist is a genuine
# re-run. Anything else is a real failure and must stop provisioning.
is_already_applied() {
  grep -qiE 'already exists|duplicate (key|object|column)' <<<"$APPLY_OUTPUT"
}

MIGRATION_FAILURES=0

# A migration written in MySQL cannot run on PostgreSQL, wherever it appears.
#
# This test used to guard only the post-journal loop, so the three journalled
# MySQL files (0000_fancy_iceman, 0001_orange_gideon, 0002_shiny_callisto) were
# handed to psql unconditionally and failed on `CREATE TABLE \`users\``. They are
# not needed: 0000_postgresql_baseline creates the same tables in PostgreSQL
# syntax. Detection is therefore a property of the file, not of its position in
# the journal.
#
# Comments are stripped first because every migration's prose header names
# identifiers in backticks, and matching those made the detector reject its own
# documentation.
is_legacy_mysql() {
  local sql_without_comments
  # Do not use `sed | grep -q` here while pipefail is enabled. On large MySQL
  # migrations grep exits after the first match, sed receives SIGPIPE, and the
  # pipeline incorrectly returns non-zero even though a MySQL token was found.
  sql_without_comments="$(sed -e 's/--.*$//' -e '/^[[:space:]]*$/d' "$1")"
  grep -qiE '`[A-Za-z_][A-Za-z0-9_]*`|MODIFY[[:space:]]+COLUMN|ENGINE[[:space:]]*=|AUTO_INCREMENT' \
    <<<"$sql_without_comments"
}

run_migration() {
  local file="$1" tag="$2"
  if apply "$file"; then
    log "applied ${tag}"
    return 0
  fi
  if is_already_applied; then
    log "skipped ${tag} (already applied)"
    return 0
  fi
  log "FAILED ${tag}"
  # Print the real reason. Losing it is what allowed a broken schema to be
  # reported as a healthy one for an entire session.
  printf '%s\n' "$APPLY_OUTPUT" | sed 's/^/    /' | head -12
  MIGRATION_FAILURES=$((MIGRATION_FAILURES + 1))
  return 1
}

log "applying ${#JOURNAL_TAGS[@]} journalled migrations"
for tag in "${JOURNAL_TAGS[@]}"; do
  file="drizzle/${tag}.sql"
  if [[ ! -f "$file" ]]; then
    log "MISSING ${file}"
    exit 1
  fi
  if is_legacy_mysql "$file"; then
    log "skipped ${tag} (legacy MySQL dialect, journalled)"
    continue
  fi
  run_migration "$file" "$tag" || true
done

# Post-journal migrations carry the platform forward and are written to be
# idempotent (IF NOT EXISTS). Apply them in lexical order after the journal.
for file in $(ls drizzle/*.sql | sort); do
  tag="$(basename "$file" .sql)"
  if printf '%s\n' "${JOURNAL_TAGS[@]}" | grep -qx "$tag"; then continue; fi
  if is_legacy_mysql "$file"; then
    log "skipped ${tag} (legacy MySQL dialect)"
    continue
  fi
  run_migration "$file" "$tag" || true
done

if (( MIGRATION_FAILURES > 0 )); then
  log "${MIGRATION_FAILURES} migration(s) failed; the schema is not trustworthy"
  exit 1
fi

TABLE_COUNT=$(psql -h "$DB_HOST" -p "$DB_PORT" -U "$DB_USER" -d "$DB_NAME" -tAc \
  "SELECT count(*) FROM information_schema.tables WHERE table_schema='public'")
log "public tables present: ${TABLE_COUNT}"

# A partial schema means the integration suite would test far less than it claims.
# The floor was 40 while a correct provision produces 74, so a database missing
# 25 tables cleared the check and the gap stayed invisible for an entire session.
# It is now set just below the real schema size, leaving only enough slack to
# tolerate a migration that legitimately drops a table.
MINIMUM_TABLES="${HRB_TEST_MIN_TABLES:-72}"
if (( TABLE_COUNT < MINIMUM_TABLES )); then
  log "expected at least ${MINIMUM_TABLES} tables; the schema is incomplete"
  exit 1
fi

printf 'DATABASE_URL=postgresql://%s:%s@%s:%s/%s\n' \
  "$DB_USER" "$DB_PASSWORD" "$DB_HOST" "$DB_PORT" "$DB_NAME"
