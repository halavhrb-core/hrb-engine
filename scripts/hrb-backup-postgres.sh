#!/usr/bin/env bash
# Creates a consistent PostgreSQL custom-format dump. It never prints DATABASE_URL.
set -Eeuo pipefail
umask 077

read_env() {
  local name="$1" line value file
  for file in /etc/hrb/hrb-platform-canonical.env /etc/hrb/env.production /root/.hrb-link-secrets /etc/hrb/hrb-external-services.env /etc/environment; do
    [ -f "$file" ] || continue
    line="$(grep -E "^[[:space:]]*(export[[:space:]]+)?${name}=" "$file" 2>/dev/null | tail -n1 || true)"
    [ -n "$line" ] || continue
    value="$(printf '%s' "$line" | sed -E 's/^[[:space:]]*(export[[:space:]]+)?[^=]+=//')"
    if [[ "$value" == \"*\" ]] || [[ "$value" == \'*\' ]]; then value="${value:1:${#value}-2}"; fi
    [ -n "$value" ] || continue
    printf '%s' "$value"
    return 0
  done
  return 1
}

DESTINATION="${1:-${HRB_BACKUP_DIR:-/var/backups/hrb}}"
DATABASE_URL="${HRB_BACKUP_DATABASE_URL:-$(read_env DATABASE_URL || true)}"
printf '%s' "$DATABASE_URL" | grep -Eq '^postgres(ql)?://' || { echo 'FAIL=DATABASE_URL_NOT_READY'; exit 65; }
command -v pg_dump >/dev/null 2>&1 || { echo 'FAIL=PG_DUMP_NOT_AVAILABLE'; exit 69; }

mkdir -p "$DESTINATION"
chmod 700 "$DESTINATION"
timestamp="$(date -u +%Y%m%dT%H%M%SZ)"
dump="$DESTINATION/hrb-postgres-${timestamp}.dump"
manifest="$dump.sha256"

pg_dump "$DATABASE_URL" --format=custom --no-owner --no-privileges --file="$dump"
chmod 600 "$dump"
sha256sum "$dump" > "$manifest"
chmod 600 "$manifest"
printf 'BACKUP=PASS\n'
printf 'BACKUP_FILE=%s\n' "$(basename "$dump")"
printf 'BACKUP_SHA256_FILE=%s\n' "$(basename "$manifest")"
printf 'BACKUP_BYTES=%s\n' "$(stat -c%s "$dump")"
