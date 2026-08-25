#!/usr/bin/env bash
set -uo pipefail
set +x

# HRB705 host-side evidence probe.
# Read-only by design: no service, network, repository, database, or data mutation.
# Execute on HRB705 only through: hrbctl run "bash <PATH_TO>/ops/hrb705-host-readonly-probe.sh"

readonly CURL_CONNECT_TIMEOUT_SECONDS=2
readonly CURL_MAX_TIME_SECONDS=5
readonly JOURNAL_LINES=200

section() {
  printf '\n=== %s ===\n' "$1"
}

redact() {
  sed -E \
    -e 's#(postgres(ql)?|mysql|mariadb|mongodb(\+srv)?|redis)://[^[:space:]"'"'"'<>]+#[REDACTED_DATABASE_URI]#Ig' \
    -e 's#([Aa]uthorization|[Pp]roxy-[Aa]uthorization):[[:space:]]*[^[:space:]]+([[:space:]]+[^[:space:]]+)?#\1: [REDACTED]#g' \
    -e 's#([Bb]earer)[[:space:]]+[A-Za-z0-9._~+/=-]+#\1 [REDACTED]#g' \
    -e 's#("?([A-Za-z0-9_.-]*(password|passwd|pwd|token|authorization|secret|cookie|api[_-]?key|apikey|database_url)[A-Za-z0-9_.-]*)"?[[:space:]]*[:=][[:space:]]*)("[^"]*"|'"'"'[^'"'"']*'"'"'|[^[:space:],;}]+)#\1[REDACTED]#Ig' \
    -e 's#--(password|passwd|token|client-secret|secret|api-key)(=|[[:space:]]+)("[^"]*"|'"'"'[^'"'"']*'"'"'|[^[:space:]]+)#--\1=[REDACTED]#Ig' \
    -e 's#[A-Za-z0-9_-]{16,}\.[A-Za-z0-9_-]{16,}\.[A-Za-z0-9_-]{16,}#[REDACTED_JWT]#g'
}

show_unit() {
  local unit="$1"
  if command -v systemctl >/dev/null 2>&1; then
    printf 'UNIT=%s\n' "$unit"
    systemctl show "$unit" \
      --property=LoadState,ActiveState,SubState,Result,ExecMainStatus \
      --no-pager 2>&1 | redact
  else
    printf 'UNIT=%s\nSYSTEMCTL=UNAVAILABLE\n' "$unit"
  fi
}

show_listener() {
  local port="$1"
  if command -v ss >/dev/null 2>&1; then
    ss -H -ltnp 2>&1 |
      awk -v port="$port" '$4 ~ ("(^|:)" port "$")' |
      redact
    local rc=${PIPESTATUS[0]}
    printf 'SS_EXIT=%s\n' "$rc"
  else
    printf 'SS=UNAVAILABLE\n'
  fi
}

probe_url() {
  local label="$1"
  local url="$2"
  section "$label"

  if ! command -v curl >/dev/null 2>&1; then
    printf 'CURL=UNAVAILABLE\n'
    return 0
  fi

  curl \
    --silent \
    --show-error \
    --connect-timeout "$CURL_CONNECT_TIMEOUT_SECONDS" \
    --max-time "$CURL_MAX_TIME_SECONDS" \
    --request GET \
    --header 'Accept: application/json' \
    --write-out '\nHTTP_STATUS=%{http_code}\n' \
    "$url" 2>&1 | redact
  local rc=${PIPESTATUS[0]}
  printf 'CURL_EXIT=%s\n' "$rc"
}

printf '%s\n' \
  'HRB705_HOST_READONLY_PROBE=BEGIN' \
  'READ_ONLY=1' \
  'REAL_DATA_WRITES=0'
printf 'UTC=%s\n' "$(date -u +'%Y-%m-%dT%H:%M:%SZ')"

section 'HOST'
hostname 2>&1 | redact
uptime 2>&1 | redact

section 'SSH_SERVICE'
show_unit sshd.service
show_unit ssh.service

section 'PORT_22_LISTENER'
show_listener 22

section 'HRB_PLATFORM_SERVICE'
show_unit hrb-platform.service

section 'HRB_FRONTEND_SERVICE'
show_unit hrb-frontend.service

section 'CADDY_SERVICE'
show_unit caddy.service

section 'PORT_3101_LISTENER'
show_listener 3101

section 'POSTGRESQL_SERVICE'
show_unit postgresql.service
if command -v systemctl >/dev/null 2>&1; then
  systemctl list-units 'postgresql*.service' --all --no-legend --no-pager 2>&1 | redact
fi

section 'POSTGRESQL_CONTAINERS'
if command -v docker >/dev/null 2>&1; then
  docker ps --no-trunc --format '{{.Names}}\t{{.Image}}\t{{.Status}}' 2>&1 |
    awk 'BEGIN { IGNORECASE=1 } /postgres|postgis|timescale|supabase/ { print }' |
    redact
elif command -v podman >/dev/null 2>&1; then
  podman ps --no-trunc --format '{{.Names}}\t{{.Image}}\t{{.Status}}' 2>&1 |
    awk 'BEGIN { IGNORECASE=1 } /postgres|postgis|timescale|supabase/ { print }' |
    redact
else
  printf 'CONTAINER_RUNTIME=UNAVAILABLE\n'
fi

probe_url 'LOCAL_HEALTH' 'http://127.0.0.1:3101/api/health'
probe_url 'LOCAL_VERSION' 'http://127.0.0.1:3101/api/version'

section 'HRB_PLATFORM_LATEST_RUNTIME_LOG_SANITIZED'
if command -v journalctl >/dev/null 2>&1; then
  journalctl \
    --unit=hrb-platform.service \
    --lines="$JOURNAL_LINES" \
    --no-pager \
    --output=short-iso 2>&1 | redact
  printf 'JOURNAL_EXIT=%s\n' "${PIPESTATUS[0]}"
else
  printf 'JOURNALCTL=UNAVAILABLE\n'
fi

printf '%s\n' \
  'HRB705_HOST_READONLY_PROBE=END' \
  'REAL_DATA_WRITES=0'
