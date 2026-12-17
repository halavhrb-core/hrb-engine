#!/bin/bash
# Run only as a non-root local test user. Two temporary clusters, no customer data.
set -euo pipefail
umask 077
cd "$(dirname "$0")/../.."
root=$PWD
unset PGOPTIONS PGPASSWORD PGHOSTADDR PGSERVICE PGSERVICEFILE
export PGHOST=127.0.0.1 PGPORT=54923 PGUSER=agent PGDATABASE=hrb_guard_test
export SCRATCH=$(mktemp -d)
export N8N_BIN="${N8N_BIN:-$(command -v n8n || true)}"
test -x "$N8N_BIN"
export HRB_PROOF_DIR="${HRB_PROOF_DIR:-$root/artifacts/autonomy}"
mkdir -p "$HRB_PROOF_DIR"
cleanup(){
 if [ -n "${job-}" ]; then kill "$job" 2>/dev/null || true; wait "$job" || true; fi
 pg_ctl -D "$SCRATCH/db" -m fast -w stop >/dev/null 2>&1 || true
 rm -rf -- "$SCRATCH"
}
trap cleanup EXIT
initdb --locale=C.UTF-8 -A trust -E UTF8 -D "$SCRATCH/db" -U agent >/dev/null
pg_ctl -D "$SCRATCH/db" -l "$SCRATCH/postgres.log" -o "-p $PGPORT -c listen_addresses='127.0.0.1' -c unix_socket_directories=''" -w start
createdb hrb_guard_test
export DATABASE_URL="postgresql://$PGUSER@$PGHOST:$PGPORT/hrb_guard_test"
psql -Xq -v ON_ERROR_STOP=1 -1 -f integrations/n8n/scripts/operation-guard.sql
psql -Xq -v ON_ERROR_STOP=1 -f autonomy/install.sql
psql -Xq -v ON_ERROR_STOP=1 -c 'create role isolated_worker login noinherit'
psql -Xq -v ON_ERROR_STOP=1 -v worker=isolated_worker -v tenant=lab-a -f autonomy/grants.sql
export HRB_LOCAL_TENANT=lab-a HRB_LAB=1 HRB_LOCAL_TOKEN=$(openssl rand -hex 32)
export HRB_EXECUTOR_TOKEN="$HRB_LOCAL_TOKEN" HRB_TEST_BATCH="$SCRATCH/batch.json"
node autonomy/lab.mjs --seed-only "$HRB_TEST_BATCH"
source autonomy/transport/offline.env
export NODE_OPTIONS="--require=$root/autonomy/lab/offline.cjs"
DATABASE_URL="postgresql://isolated_worker@$PGHOST:$PGPORT/hrb_guard_test" node autonomy/run.mjs &
job=$!
sleep 1
# Run the daily webhook first. The coordinator subsequently reads the same persistent jobs.
bash autonomy/lab/n8n.sh
for label in first repeat; do
 python3 -B scripts/hrb-coordinator.py --local-batch --root "$root" --state "$SCRATCH/coord" >"$HRB_PROOF_DIR/$label.json"
done
cp "$SCRATCH/coord/state.json" "$HRB_PROOF_DIR/coordinator.json"
node autonomy/lab/read-daily.mjs
test "$(psql -Atc "select count(*) from hrb_local.requests where attempts=1 and state='succeeded'")" = 59
test "$(psql -Atc 'select count(*) from hrb_local.daily')" = 1
test "$(psql -Atc 'select count(*) from hrb_n8n_guard.admissions')" = 1711
test ! -e "$SCRATCH/network-denied"
echo "accepted=59 attempts=59 daily=1 admissions=1711"
