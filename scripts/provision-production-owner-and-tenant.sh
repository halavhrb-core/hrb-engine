#!/usr/bin/env bash
# Idempotent production provisioning wrapper for the canonical deployment.
# It reads runtime settings only from protected host environment files and
# delegates all writes to the existing official Node provisioning scripts.
# No password, token, database URL, or hash is ever echoed.
set -Eeuo pipefail

read_env() {
  local name="$1" line val file
  for file in /etc/hrb/hrb-platform-canonical.env /root/.hrb-link-secrets /etc/hrb/hrb-external-services.env /etc/environment; do
    [ -f "$file" ] || continue
    line="$(grep -E "^[[:space:]]*(export[[:space:]]+)?${name}=" "$file" 2>/dev/null | tail -n1 || true)"
    [ -n "$line" ] || continue
    val="$(printf '%s' "$line" | sed -E 's/^[[:space:]]*(export[[:space:]]+)?[^=]+=//')"
    val="${val#\"}"; val="${val%\"}"
    val="${val#\'}"; val="${val%\'}"
    [ -n "$val" ] || continue
    printf '%s' "$val"
    return 0
  done
  return 1
}

TENANT_ID="$(read_env DEFAULT_TENANT_ID || true)"
[ -n "$TENANT_ID" ] && [ "$TENANT_ID" != "default" ] || TENANT_ID="burq-ghaith"
DATABASE_URL="$(read_env DATABASE_URL || true)"
OWNER_BOOTSTRAP_PASSWORD="$(read_env OWNER_BOOTSTRAP_PASSWORD || true)"

printf '%s\n' 'HRB_PRODUCTION_PROVISION_V2=1'
printf '%s\n' "tenant_id=$TENANT_ID"
printf '%s\n' "database_url=$([ -n "$DATABASE_URL" ] && printf PRESENT || printf MISSING)"
printf '%s\n' "owner_bootstrap_password=$([ "${#OWNER_BOOTSTRAP_PASSWORD}" -ge 12 ] && printf PRESENT || printf MISSING)"

printf '%s' "$DATABASE_URL" | grep -Eq '^postgres(ql)?://' || { echo 'FAIL=DATABASE_URL_NOT_READY'; exit 65; }
[ "${#OWNER_BOOTSTRAP_PASSWORD}" -ge 12 ] || { echo 'FAIL=OWNER_BOOTSTRAP_PASSWORD_NOT_READY'; exit 65; }
export DATABASE_URL DEFAULT_TENANT_ID

before_tenants="$(psql "$DATABASE_URL" -X -tAc 'select count(*) from tenants')"
before_users="$(psql "$DATABASE_URL" -X -tAc "select count(*) from users where lower(email) = 'ferad@halavhrb.com'")"
printf '%s\n' "before_tenants=$before_tenants"
printf '%s\n' "before_owner_users=$before_users"

# The owner script is the sole implementation of Argon2id credential creation.
# Pass the password through stdin so it never appears in process arguments or logs.
printf '%s' "$OWNER_BOOTSTRAP_PASSWORD" |
  node scripts/provision-owner-credential.mjs --email ferad@halavhrb.com --tenant "$TENANT_ID" --stdin 2>&1 |
  grep -viE 'password|secret|hash|open_id'
printf '%s\n' 'OWNER_PROVISION=PASS'

# The tenant script owns the membership, registration, subscription, and legal gate writes.
node scripts/provision-tenant.mjs \
  --tenant "$TENANT_ID" \
  --name 'شركة برق غيث اللوجستية' \
  --owner ferad@halavhrb.com \
  --approved-by 'HRB Platform Owner' \
  --plan FULL_PLATFORM 2>&1 |
  grep -viE 'secret|hash|open_id'
printf '%s\n' 'TENANT_PROVISION=PASS'

after_tenants="$(psql "$DATABASE_URL" -X -tAc 'select count(*) from tenants')"
owner_state="$(psql "$DATABASE_URL" -X -tAc "select concat(role,':',tenant_id) from users where lower(email) = 'ferad@halavhrb.com' limit 1")"
membership_state="$(psql "$DATABASE_URL" -X -tAc "select concat(tenant_role,':',status) from tenant_memberships where tenant_id = '$TENANT_ID' and user_open_id = (select openid from users where lower(email) = 'ferad@halavhrb.com' limit 1) limit 1")"
printf '%s\n' "after_tenants=$after_tenants"
printf '%s\n' "owner_state=$owner_state"
printf '%s\n' "owner_membership=$membership_state"
[ "$owner_state" = "admin:$TENANT_ID" ] || { echo 'FAIL=OWNER_ROLE_OR_TENANT'; exit 1; }
[ "$membership_state" = 'owner:active' ] || { echo 'FAIL=OWNER_MEMBERSHIP'; exit 1; }
printf '%s\n' 'PROVISION=PASS'
