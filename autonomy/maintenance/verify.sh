#!/usr/bin/env bash
# PostgreSQL binaries on PATH. No connection to the host database.
set -euo pipefail
cd "$(dirname "$0")"
unset PGSERVICE PGHOSTADDR PGDATABASE PGUSER DATABASE_URL
scratch=$(mktemp -d /tmp/hrb-maintenance.XXXXXXXX)
trap 'pg_ctl -D "$scratch/db" -m fast -w stop >/dev/null 2>&1 || true; rm -rf -- "$scratch"' EXIT
PGPASSWORD=$(openssl rand -hex 32)
HRB_TEST_WORKER_KEY=$(openssl rand -hex 32)
export PGPASSWORD HRB_TEST_WORKER_KEY
printf '%s\n' "$PGPASSWORD" >"$scratch/auth"
initdb --pwfile="$scratch/auth" -D "$scratch/db" -U fixture_admin --no-locale -E UTF8 -A scram-sha-256 >"$scratch/setup.log"
pg_ctl -D "$scratch/db" -l "$scratch/log" -o "-c listen_addresses='127.0.0.1' -c unix_socket_directories='' -p 55232" -w start >/dev/null || { cat "$scratch/log"; exit 1; }
export PGHOST=127.0.0.1 PGPORT=55232 PGUSER=fixture_admin PGDATABASE=postgres
createdb hrb_maintenance_test
export PGDATABASE=hrb_maintenance_test
psql -X -q -v ON_ERROR_STOP=1 <<'SQL'
CREATE TABLE public.tenants (id varchar(64) PRIMARY KEY);
CREATE TABLE public.branches (tenant_id varchar(64), id integer, PRIMARY KEY(tenant_id,id));
\getenv passwd HRB_TEST_WORKER_KEY
CREATE ROLE worker LOGIN NOBYPASSRLS PASSWORD :'passwd';
SQL
psql -X -q -v ON_ERROR_STOP=1 -f "${HRB_MAINTENANCE_SCHEMA:-../../drizzle/0067_owner_maintenance.sql}"
psql -X -q -v ON_ERROR_STOP=1 -f install.sql
psql -X -q -v ON_ERROR_STOP=1 <<'SQL'
GRANT SELECT ON factory_maintenance_assets TO worker;
GRANT SELECT, UPDATE ON factory_maintenance_plans TO worker;
GRANT SELECT, INSERT, UPDATE ON factory_maintenance_work_orders TO worker;
GRANT SELECT, INSERT ON hrb_maintenance_events TO worker;
SQL
node --test --test-reporter=tap maintenance.test.mjs
