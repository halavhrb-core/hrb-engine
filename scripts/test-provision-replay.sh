#!/usr/bin/env bash
# Use only an isolated local PostgreSQL instance. Requires a role with CREATEDB.
# Execute from the repository root with PGUSER, PGPORT and optional PGPASSWORD.
set -euo pipefail
: "${PGUSER:?Provide the disposable test role}"
: "${PGPORT:?Provide the disposable test port}"
[[ "$PGUSER" =~ ^[a-zA-Z_][a-zA-Z0-9_]*$ && "$PGPORT" =~ ^[0-9]{1,5}$ ]] || exit 2
[[ -f drizzle/meta/_journal.json && -f scripts/test-provision-catalog.sql ]] || exit 2
unset PGSERVICE PGHOSTADDR PGSERVICEFILE PGOPTIONS
export PGHOST=127.0.0.1 PGDATABASE=postgres
export HRB_TEST_DB_HOST="$PGHOST" HRB_TEST_DB_PORT="$PGPORT" HRB_TEST_DB_USER="$PGUSER"
export HRB_TEST_DB_PASSWORD="${PGPASSWORD:-hrb_local_test}"
dir=$(mktemp -d)
db="hrb_test_replay_${BASHPID}_${RANDOM}"
copy="${db}_restore"
made_source=0
made_copy=0
cleanup() {
  if (( made_copy )); then dropdb "$copy"; fi
  if (( made_source )); then dropdb "$db"; fi
  rm -rf -- "$dir"
}
trap cleanup EXIT
createdb "$db"
made_source=1
export HRB_TEST_DB_NAME="$db"
psql -X -Atc 'SHOW server_version'
for pass in 1 2; do
  bash scripts/provision-test-database.sh | sed '/^DATABASE_URL=/d' > "$dir/run-$pass.log" || {
    grep -A3 'FAILED' "$dir/run-$pass.log" >&2 || true
    exit 1
  }
  tail -1 "$dir/run-$pass.log"
  pg_dump --schema-only --no-owner --no-acl -d "$db" |
    sed -E '/^\\(un)?restrict /d' > "$dir/schema-$pass.sql"
done
cmp "$dir/schema-1.sql" "$dir/schema-2.sql"
echo "Identical schema after two passes"
pg_dump -Fc -d "$db" -f "$dir/source.dump"
createdb "$copy"
made_copy=1
pg_restore --exit-on-error --no-owner -d "$copy" "$dir/source.dump"
for database in "$db" "$copy"; do
  bash scripts/assert-latest-canonical-schema.sh "$PGUSER" "$database" --disposable-loopback
  psql -X -At -d "$database" -v ON_ERROR_STOP=1 -c "SELECT count(*) FROM information_schema.tables WHERE table_schema='public'"
  psql -X -qAt -d "$database" -v ON_ERROR_STOP=1 -f scripts/test-provision-catalog.sql > "$dir/$database"
done
cmp "$dir/$db" "$dir/$copy"
echo "Restored relations, columns, constraint names and validation flags, counts and row digests matched"
(cd "$dir"; sha256sum schema-1.sql schema-2.sql "$db" "$copy")
