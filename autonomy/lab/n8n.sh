#!/bin/bash
set -euo pipefail
umask 077
cd "$(dirname "$0")/../.."
: "${N8N_BIN:?}" "${HRB_LAB:?}"
export PGPORT=54928
export PGDATABASE=postgres
unset GUARD_TEST_DSN DATABASE_URL
mkdir -p artifacts
SCRATCH=$(mktemp -d "$PWD/artifacts/n8n.XXXXXX")
export SCRATCH
cleanup(){
  if [ -n "${pid-}" ];then kill "$pid" 2>/dev/null || true; wait "$pid" 2>/dev/null || true;fi
  if [ -n "${mock-}" ];then kill "$mock" 2>/dev/null || true;wait "$mock" 2>/dev/null || true;fi
  if [[ -f "$SCRATCH/network-denied" ]];then echo "Blocked sockets $(wc -l <"$SCRATCH/network-denied")";fi
  pg_ctl -D "$SCRATCH/db" -m fast -w stop >/dev/null 2>&1 || true
  case "$SCRATCH" in "$PWD"/artifacts/n8n.??????) rm -rf -- "$SCRATCH";; esac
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
export N8N_PORT=15788 N8N_LISTEN_ADDRESS=127.0.0.1 N8N_HOST=127.0.0.1 N8N_RUNNERS_BROKER_PORT=15789 N8N_RUNNERS_BROKER_LISTEN_ADDRESS=127.0.0.1
export N8N_LOG_LEVEL=info N8N_LOG_OUTPUT=console N8N_ENFORCE_SETTINGS_FILE_PERMISSIONS=true GENERIC_TIMEZONE=Asia/Riyadh
export N8N_GRACEFUL_SHUTDOWN_TIMEOUT=5 N8N_PROTOCOL=http
export NO_PROXY=localhost,127.0.0.1,::1 no_proxy=localhost,127.0.0.1,::1
export HRB_DAILY_N8N_TOKEN=$(openssl rand -hex 32)
export HRB_OWNER_EXECUTION_N8N_TOKEN=$(openssl rand -hex 32)
export N8N_ENCRYPTION_KEY=$(openssl rand -hex 32)
export HRB_FIXTURE=false
: "${HRB_EXECUTOR_TOKEN:?}"
mkdir -p "$PWD/artifacts"
initdb --locale=C.UTF-8 -A trust -E UTF8 -D "$SCRATCH/db" -U agent > "$SCRATCH/init.log"
pg_ctl -D "$SCRATCH/db" -l "$SCRATCH/postgres.log" -o "-p $PGPORT -c listen_addresses='127.0.0.1' -c unix_socket_directories=''" -w start
createdb n8n_sandbox
export PGDATABASE=n8n_sandbox
n8n="$N8N_BIN"
export WF="$PWD/integrations/n8n/workflows/hrb-private-agents-and-runtime.json"
node --input-type=module <<'JS'
import fs from 'node:fs'
const e=process.env,root=e.SCRATCH;
const auth=Object.entries({'hrb-executor-outbound':e.HRB_EXECUTOR_TOKEN,'hrb-batch-inbound':e.HRB_OWNER_EXECUTION_N8N_TOKEN,'hrb-daily-inbound':e.HRB_DAILY_N8N_TOKEN}).map(([id,t])=>({id,name:id,type:'httpHeaderAuth',data:{name:'Authorization',value:'Bearer '+t}}))
fs.writeFileSync(root+'/auth.json',JSON.stringify(auth))
const flows=JSON.parse(fs.readFileSync(e.WF))
// Only the throwaway lab DB may keep successful rows for independent readback.
if(e.HRB_LAB!=='1'||e.DB_POSTGRESDB_DATABASE!=='n8n_sandbox')throw Error('UNSAFE')
for(const f of flows)f.settings.saveDataSuccessExecution='all'
for(const f of flows)for(const n of f.nodes){
 if(n.type.endsWith('scheduleTrigger'))n.disabled=true

}
fs.writeFileSync(root+'/flow.json',JSON.stringify(flows))
fs.writeFileSync(root+'/ids',[flows[0].id,flows[2].id].join('\n')+'\n')
JS
"$n8n" import:credentials --input="$SCRATCH/auth.json" > "$SCRATCH/credentials.log" 2>&1 || { tail -12 "$SCRATCH/credentials.log"; exit 1; }
rm "$SCRATCH/auth.json"
grep -E 'Successfully|Error|error' "$SCRATCH/credentials.log"|tail -6
"$n8n" import:workflow --input="$SCRATCH/flow.json" > "$SCRATCH/workflows.log" 2>&1 || { tail -12 "$SCRATCH/workflows.log"; exit 1; }
tail -3 "$SCRATCH/workflows.log"
while read -r id; do
 "$n8n" publish:workflow --id="$id" > "$SCRATCH/publish.log" 2>&1 || { tail -10 "$SCRATCH/publish.log"; exit 1; }
done < "$SCRATCH/ids"
"$n8n" start > "$SCRATCH/n8n.log" 2>&1 &
pid=$!
for i in $(seq 1 80); do
 if curl -sSf http://127.0.0.1:15788/healthz/readiness >/dev/null 2>&1;then break;fi
 if ! kill -0 "$pid" 2>/dev/null; then tail -22 "$SCRATCH/n8n.log";exit 1;fi
 sleep 1
done
sleep 3
grep '^Version: ' "$SCRATCH/n8n.log"
node autonomy/lab/check.mjs || { tail -30 "$SCRATCH/n8n.log";exit 1; }
# Workflow settings deliberately persist no customer payload or execution headers.
for _ in {1..100};do
  left=$(psql -Atc "SELECT count(*) FROM execution_entity WHERE status NOT IN ('success');")
  [ "$left" = 0 ] && break
  sleep .3
done
psql -Atc 'SELECT id,status FROM execution_entity ORDER BY id;'
test "$left" = 0
test "$(psql -Atc "SELECT count(*) FROM execution_entity WHERE status='success';")" -eq 16
test ! -f "$SCRATCH/network-denied"
echo "n8n unfinished or failed rows $left" 
