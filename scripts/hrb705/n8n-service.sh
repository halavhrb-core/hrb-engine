#!/bin/bash
# Runs inside the dedicated, loopback-only n8n service or its transient import unit.
set -Eeuo pipefail
umask 077
cd "$(dirname "$0")/../.."
source autonomy/transport/offline.env
export HOME="${STATE_DIRECTORY:?}" N8N_USER_FOLDER="$STATE_DIRECTORY"
export DB_TYPE=postgresdb NODE_ENV=production N8N_HOST=127.0.0.1 N8N_PORT=15788
export N8N_LISTEN_ADDRESS=127.0.0.1 N8N_PROTOCOL=http N8N_RUNNERS_BROKER_PORT=15789
export N8N_RUNNERS_BROKER_LISTEN_ADDRESS=127.0.0.1 N8N_ENFORCE_SETTINGS_FILE_PERMISSIONS=true
export TZ=Asia/Riyadh GENERIC_TIMEZONE=Asia/Riyadh N8N_BLOCK_ENV_ACCESS_IN_NODE=true
export N8N_PUBLIC_API_DISABLED=true N8N_DISABLE_UI=true N8N_LOG_LEVEL=warn
export EXECUTIONS_DATA_SAVE_ON_SUCCESS=none EXECUTIONS_DATA_SAVE_ON_ERROR=none
export N8N_GRACEFUL_SHUTDOWN_TIMEOUT=100
unset HTTP_PROXY HTTPS_PROXY ALL_PROXY http_proxy https_proxy all_proxy HRB_LAB
export NO_PROXY=localhost,127.0.0.1,::1 no_proxy=localhost,127.0.0.1,::1
n8n=/usr/local/bin/n8n
[[ "$("$n8n" --version)" = 2.42.4 ]] || exit 65
case "$1" in
  import)
    # Credentials exist in plaintext only in the private service tmpfs.
    d=$(mktemp -d "${RUNTIME_DIRECTORY:?}/install.XXXXXXXX")
    trap 'rm -f -- "$d/credentials.json" "$d/workflows.json"; rmdir "$d"' EXIT
    python3 -I -B scripts/hrb705/n8n.py --materialize "$d"
    unset HRB_EXECUTOR_TOKEN HRB_DAILY_N8N_TOKEN HRB_OWNER_EXECUTION_N8N_TOKEN
    if [[ "$2" = new ]]; then "$n8n" import:credentials --input="$d/credentials.json"; fi
    rm -f -- "$d/credentials.json"
    "$n8n" import:workflow --input="$d/workflows.json"
    ;;
  start|publish:workflow|unpublish:workflow)
    unset HRB_EXECUTOR_TOKEN HRB_DAILY_N8N_TOKEN HRB_OWNER_EXECUTION_N8N_TOKEN
    exec "$n8n" "$@"
    ;;
  *) exit 64;;
esac
