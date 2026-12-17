#!/bin/bash
set -euo pipefail
umask 077
# A throwaway, isolated n8n 2.42.4 instance. Only use in an isolated test container.
cd "$(dirname "$0")/../.."
source autonomy/transport/offline.env
unset PGOPTIONS PGHOSTADDR PGSERVICE PGSERVICEFILE PGPASSWORD
export PGHOST=127.0.0.1 PGUSER=agent
export HRB_EVIDENCE_DIR="${HRB_EVIDENCE_DIR:-$PWD/../delivery}"
export HRB_AUDIT_RESULT="${HRB_AUDIT_RESULT:-$PWD/artifacts/isolated-audit}"
mkdir -p "$(dirname "$HRB_AUDIT_RESULT")"
mkdir "$HRB_AUDIT_RESULT"
export N8N_BIN="${N8N_BIN:-$(command -v n8n)}"
test -x "$N8N_BIN"
# The isolated parity code computes SHA-256 on UTF-8 assets. Allow only this built-in.
unset NODE_FUNCTION_ALLOW_EXTERNAL NODE_FUNCTION_ALLOW_BUILTIN
if [[ "${HRB_REPLAY_PARITY:-0}" = 1 ]];then export NODE_FUNCTION_ALLOW_BUILTIN=crypto; fi
export PGPORT=54929 PGDATABASE=postgres
unset GUARD_TEST_DSN DATABASE_URL
SCRATCH=$(mktemp -d /tmp/hrb-audit.XXXXXXXX)
export SCRATCH
unset pid
cleanup(){
  if [ -n "${pid-}" ];then kill "$pid" 2>/dev/null || true; wait "$pid" 2>/dev/null || true;fi
  if [[ -f "$SCRATCH/network-denied" ]];then echo "Blocked sockets $(wc -l <"$SCRATCH/network-denied")";fi
  pg_ctl -D "$SCRATCH/db" -m fast -w stop >/dev/null 2>&1 || true
  case "$SCRATCH" in /tmp/hrb-audit.????????) rm -rf -- "$SCRATCH";; esac
}
trap cleanup EXIT
export HOME="$SCRATCH"
export N8N_USER_FOLDER="$SCRATCH"
export DB_TYPE=postgresdb DB_POSTGRESDB_DATABASE=n8n_sandbox DB_POSTGRESDB_HOST=127.0.0.1 DB_POSTGRESDB_PORT="$PGPORT" DB_POSTGRESDB_USER=agent
export N8N_DIAGNOSTICS_ENABLED=false N8N_PERSONALIZATION_ENABLED=false N8N_VERSION_NOTIFICATIONS_ENABLED=false N8N_TEMPLATES_ENABLED=false
export N8N_COMMUNITY_PACKAGES_ENABLED=false N8N_HIRING_BANNER_ENABLED=false N8N_LICENSE_AUTO_RENEW_ENABLED=false N8N_SECURITY_NOTIFICATIONS_ENABLED=false
export N8N_DYNAMIC_BANNERS_ENABLED=false N8N_VERSION_NOTIFICATIONS_WHATS_NEW_ENABLED=false
export N8N_VERIFIED_PACKAGES_ENABLED=false N8N_UNVERIFIED_PACKAGES_ENABLED=false
export NODE_OPTIONS="--require=$PWD/autonomy/lab/offline.cjs"
export N8N_PORT=15790 N8N_LISTEN_ADDRESS=127.0.0.1 N8N_HOST=127.0.0.1 N8N_RUNNERS_BROKER_PORT=15791 N8N_RUNNERS_BROKER_LISTEN_ADDRESS=127.0.0.1
export N8N_LOG_LEVEL=info N8N_LOG_OUTPUT=console N8N_ENFORCE_SETTINGS_FILE_PERMISSIONS=true GENERIC_TIMEZONE=Asia/Riyadh
export N8N_GRACEFUL_SHUTDOWN_TIMEOUT=5 N8N_PROTOCOL=http
export NO_PROXY=localhost,127.0.0.1,::1 no_proxy=localhost,127.0.0.1,::1
export HRB_DAILY_N8N_TOKEN=$(openssl rand -hex 32)
export HRB_OWNER_EXECUTION_N8N_TOKEN=$(openssl rand -hex 32)
export N8N_ENCRYPTION_KEY=$(openssl rand -hex 32)
export HRB_EXECUTOR_TOKEN=$(openssl rand -hex 32)
initdb --locale=C.UTF-8 -A trust -E UTF8 -D "$SCRATCH/db" -U agent > "$SCRATCH/init.log"
pg_ctl -D "$SCRATCH/db" -l "$SCRATCH/postgres.log" -o "-p $PGPORT -c listen_addresses='127.0.0.1' -c unix_socket_directories=''" -w start
createdb n8n_sandbox
export PGDATABASE=n8n_sandbox
n8n="$N8N_BIN"
export N8N_SECURE_COOKIE=false
"$n8n" start > "$SCRATCH/n8n.log" 2>&1 &
pid=$!
for i in $(seq 1 80); do
 if curl -sSf http://127.0.0.1:15790/healthz/readiness >/dev/null 2>&1;then break;fi
 if ! kill -0 "$pid" 2>/dev/null; then echo N8N_START_FAILED;exit 1;fi
 sleep 1
done
kill -0 "$pid"
curl --noproxy '*' -fsS http://127.0.0.1:15790/healthz/readiness >/dev/null
grep -q '^Version: 2.42.4' "$SCRATCH/n8n.log"
node autonomy/lab/replay-audit.mjs
test "$(psql -Atc 'SELECT count(*) FROM workflow_entity WHERE active')" = 0
test ! -f "$SCRATCH/network-denied"
echo AUDIT_FINISHED
