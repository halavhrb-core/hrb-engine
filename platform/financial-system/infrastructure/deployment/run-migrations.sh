#!/bin/sh
set -eu

owner_credential_value="$(tr -d '\r\n' < /run/secrets/db_owner_credential)"
app_credential_value="$(tr -d '\r\n' < /run/secrets/db_app_credential)"
worker_credential_value="$(tr -d '\r\n' < /run/secrets/db_worker_credential)"
if [ -z "$owner_credential_value" ] || [ -z "$app_credential_value" ] \
  || [ -z "$worker_credential_value" ]; then
  echo "database credentials must not be empty" >&2
  exit 1
fi
if [ "$owner_credential_value" = "$app_credential_value" ] \
  || [ "$owner_credential_value" = "$worker_credential_value" ] \
  || [ "$app_credential_value" = "$worker_credential_value" ]; then
  echo "database credentials must be distinct" >&2
  exit 1
fi

export PGPASSWORD="$owner_credential_value"
psql_base="psql --no-psqlrc --set ON_ERROR_STOP=1"

$psql_base <<'SQL'
CREATE TABLE IF NOT EXISTS public.financial_schema_migrations (
  filename text PRIMARY KEY,
  file_sha256 char(64) NOT NULL CHECK (file_sha256 ~ '^[0-9a-f]{64}$'),
  applied_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
REVOKE ALL ON public.financial_schema_migrations FROM PUBLIC;
SQL

found_migration=false
for file in /migrations/*.sql; do
  if [ ! -f "$file" ]; then
    continue
  fi
  found_migration=true
  filename="$(basename "$file")"
  file_sha256="$(sha256sum "$file" | awk '{print $1}')"
  applied_sha256="$($psql_base \
    --set filename="$filename" \
    --tuples-only --no-align \
    --command "SELECT file_sha256 FROM public.financial_schema_migrations WHERE filename = :'filename';")"

  if [ -n "$applied_sha256" ]; then
    if [ "$applied_sha256" != "$file_sha256" ]; then
      echo "applied migration digest changed: $filename" >&2
      exit 1
    fi
    continue
  fi

  $psql_base --file "$file"
  $psql_base \
    --set filename="$filename" \
    --set file_sha256="$file_sha256" \
    --command "INSERT INTO public.financial_schema_migrations (filename, file_sha256) VALUES (:'filename', :'file_sha256');"
done

if [ "$found_migration" != true ]; then
  echo "no financial migrations found" >&2
  exit 1
fi

$psql_base \
  --set app_credential_value="$app_credential_value" \
  --set worker_credential_value="$worker_credential_value" <<'SQL'
SELECT format(
  'CREATE ROLE hrb_financial_app LOGIN PASSWORD %L NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOBYPASSRLS',
  :'app_credential_value'
)
WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'hrb_financial_app')
\gexec

SELECT format(
  'ALTER ROLE hrb_financial_app PASSWORD %L NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOBYPASSRLS',
  :'app_credential_value'
)
\gexec

SELECT format(
  'CREATE ROLE hrb_financial_worker LOGIN PASSWORD %L NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOBYPASSRLS',
  :'worker_credential_value'
)
WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'hrb_financial_worker')
\gexec

SELECT format(
  'ALTER ROLE hrb_financial_worker PASSWORD %L NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOBYPASSRLS',
  :'worker_credential_value'
)
\gexec

SELECT format(
  'REVOKE CONNECT ON DATABASE %I FROM PUBLIC',
  current_database()
)
\gexec

SELECT format(
  'GRANT CONNECT ON DATABASE %I TO hrb_financial_app',
  current_database()
)
\gexec

SELECT format(
  'GRANT CONNECT ON DATABASE %I TO hrb_financial_worker',
  current_database()
)
\gexec

REVOKE CREATE ON SCHEMA public FROM PUBLIC;
REVOKE EXECUTE ON ALL FUNCTIONS IN SCHEMA app FROM PUBLIC;
GRANT USAGE ON SCHEMA public, app TO hrb_financial_app;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA app TO hrb_financial_app;
GRANT SELECT ON ALL TABLES IN SCHEMA public TO hrb_financial_app;
REVOKE ALL ON public.financial_schema_migrations FROM hrb_financial_app;
GRANT INSERT ON
  public.journal_entries,
  public.journal_lines,
  public.journal_evidence_links,
  public.approval_actions,
  public.audit_log,
  public.accounting_command_receipts
TO hrb_financial_app;
GRANT UPDATE (status, posted_at) ON public.journal_entries TO hrb_financial_app;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO hrb_financial_app;

REVOKE ALL ON SCHEMA public, app FROM hrb_financial_worker;
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM hrb_financial_worker;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM hrb_financial_worker;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA app FROM hrb_financial_worker;

ALTER ROLE hrb_financial_app SET statement_timeout = '15s';
ALTER ROLE hrb_financial_app SET lock_timeout = '5s';
ALTER ROLE hrb_financial_app SET idle_in_transaction_session_timeout = '15s';
ALTER ROLE hrb_financial_worker SET statement_timeout = '5s';
ALTER ROLE hrb_financial_worker SET lock_timeout = '2s';
ALTER ROLE hrb_financial_worker SET idle_in_transaction_session_timeout = '5s';
SQL

unset PGPASSWORD owner_credential_value app_credential_value worker_credential_value
