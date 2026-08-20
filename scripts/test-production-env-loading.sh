#!/usr/bin/env bash
# Verifies the production provisioning wrapper discovers DATABASE_URL from the
# documented /etc/hrb/env.production fallback without touching a real host.
set -Eeuo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
PROVISION="$ROOT/scripts/provision-production-owner-and-tenant.sh"
DEPLOY="$ROOT/scripts/deploy-canonical-safe.sh"

bash -n "$PROVISION"
bash -n "$DEPLOY"

work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
mkdir -p "$work/etc/hrb" "$work/root" "$work/bin"

# The canonical file deliberately contains no DB URL; the fallback must be read.
printf '%s\n' 'DEFAULT_TENANT_ID=burq-ghaith' > "$work/etc/hrb/hrb-platform-canonical.env"
cat > "$work/etc/hrb/env.production" <<'ENV'
DATABASE_URL=postgresql://hrb_test:local-test@127.0.0.1:5432/hrb_test
OWNER_BOOTSTRAP_PASSWORD=local-test-password-only
ENV

cat > "$work/bin/node" <<'NODE'
#!/usr/bin/env bash
printf '%s\n' 'mock_node=PASS'
NODE

cat > "$work/bin/psql" <<'PSQL'
#!/usr/bin/env bash
args="$*"
case "$args" in
  *"select id from users"*) printf '%s\n' '77' ;;
  *"select concat(role,':',tenant_id)"*) printf '%s\n' 'admin:burq-ghaith' ;;
  *"select concat(tenant_role,':',status)"*) printf '%s\n' 'owner:active' ;;
  *) printf '%s\n' '1' ;;
esac
PSQL
chmod 700 "$work/bin/node" "$work/bin/psql"

# Replace only host-specific absolute paths in a disposable copy.
sed \
  -e "s#/etc/hrb#$work/etc/hrb#g" \
  -e "s#/root/.hrb-link-secrets#$work/root/.hrb-link-secrets#g" \
  "$PROVISION" > "$work/provision.sh"
chmod 700 "$work/provision.sh"

output="$(PATH="$work/bin:$PATH" bash "$work/provision.sh")"
printf '%s\n' "$output" | grep -qx 'database_url=PRESENT'
printf '%s\n' "$output" | grep -qx 'PROVISION=PASS'
printf '%s\n' 'ENV_PRODUCTION_FALLBACK=PASS'
