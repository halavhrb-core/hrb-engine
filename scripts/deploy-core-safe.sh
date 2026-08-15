#!/usr/bin/env bash
set -Eeuo pipefail

# Deploy the verified HRB core while keeping external integrations fail-closed.
# External credential/API activation failures are evidence, not a reason to leave
# the production server on an obsolete application/schema. No business rows are
# created by this script.

LOCK=/var/lock/hrb-autodeploy.lock
exec 9>"$LOCK"
flock -w 120 9 || { echo 'FAIL=DEPLOY_LOCK_TIMEOUT'; exit 64; }

REPO=/opt/hrb-engine
BRANCH=hrb-phase3-orchestration
RELEASES=/opt/hrb-engine-releases
CURRENT=/opt/hrb-engine-current
PREVIOUS=/opt/hrb-engine-previous
BACKUP_DIR=/var/backups/hrb
mkdir -p "$RELEASES" "$BACKUP_DIR"
chmod 700 "$BACKUP_DIR"
umask 077

read_env() {
  local name="$1" line val f
  for f in /etc/hrb/hrb-platform-canonical.env /root/.hrb-link-secrets /etc/hrb/hrb-external-services.env /etc/environment; do
    [ -f "$f" ] || continue
    line="$(grep -E "^[[:space:]]*(export[[:space:]]+)?${name}=" "$f" 2>/dev/null | tail -n1 || true)"
    [ -n "$line" ] || continue
    val="$(printf '%s' "$line" | sed -E 's/^[[:space:]]*(export[[:space:]]+)?[^=]+=//; s/^[\"'\'' ]+//; s/[\"'\'' ]+$//')"
    [ -n "$val" ] || continue
    printf '%s' "$val"
    return 0
  done
  return 1
}

JWT_SECRET_VALUE="$(read_env JWT_SECRET || true)"
DATABASE_URL_VALUE="$(read_env DATABASE_URL || true)"
MAP_BROWSER_KEY="$(read_env VITE_GOOGLE_MAPS_BROWSER_KEY || true)"
MAP_SERVER_KEY="$(read_env GOOGLE_MAPS_SERVER_API_KEY || true)"
MS_CLIENT_ID="$(read_env MICROSOFT_CLIENT_ID || true)"
MS_TENANT_ID="$(read_env MICROSOFT_TENANT_ID || true)"
MS_CLIENT_SECRET="$(read_env MICROSOFT_CLIENT_SECRET || true)"

[ "${#JWT_SECRET_VALUE}" -ge 32 ] || { echo 'FAIL=JWT_SECRET_NOT_READY'; exit 65; }
printf '%s' "$DATABASE_URL_VALUE" | grep -Eq '^postgres(ql)?://' || { echo 'FAIL=DATABASE_URL_NOT_POSTGRESQL'; exit 65; }
echo CORE_RUNTIME_PREFLIGHT=PASS

REMOTE_SHA="$(git -C "$REPO" rev-parse "origin/$BRANCH")"
HEAD_SHA="$(git rev-parse HEAD)"
[ "$HEAD_SHA" = "$REMOTE_SHA" ] || { echo "FAIL=RELEASE_SHA_MISMATCH:$HEAD_SHA:$REMOTE_SHA"; exit 65; }
RELEASE="$(pwd -P)"
case "$RELEASE" in "$RELEASES"/*) ;; *) echo 'FAIL=RELEASE_PATH_OUTSIDE_RELEASES'; exit 65;; esac
OLD_TARGET="$(readlink -f "$CURRENT" 2>/dev/null || true)"
OLD_SHA="$(basename "${OLD_TARGET:-none}")"
echo "CANDIDATE_SHA=$REMOTE_SHA"
echo "PREVIOUS_DEPLOYED_SHA=$OLD_SHA"

PNPM_BIN="$(command -v pnpm || true)"
[ -n "$PNPM_BIN" ] || PNPM_BIN=/root/.local/share/pnpm/pnpm
[ -x "$PNPM_BIN" ] || { echo 'FAIL=PNPM_NOT_AVAILABLE'; exit 62; }

rm -rf -- node_modules dist
CI=1 NODE_ENV=development "$PNPM_BIN" install --frozen-lockfile --prod=false
[ -f node_modules/@types/node/package.json ] || { echo 'FAIL=NODE_TYPES_MISSING'; exit 66; }
[ -f node_modules/vite/client.d.ts ] || { echo 'FAIL=VITE_CLIENT_MISSING'; exit 66; }
"$PNPM_BIN" check
echo TYPECHECK=PASS
node --test scripts/verify-workflow-startup.test.mjs
node scripts/verify-workflow-startup.mjs
node --test scripts/verify-postgresql-contract.test.mjs
node scripts/verify-postgresql-contract.mjs
node --test scripts/verify-mobile-runtime.test.mjs
echo STATIC_AND_MOBILE_GATES=PASS

VITE_GOOGLE_MAPS_BROWSER_KEY="$MAP_BROWSER_KEY" "$PNPM_BIN" build
test -s dist/index.js
test -f dist/public/index.html
echo BUILD=PASS

# PostgreSQL source of truth.
docker inspect hrb-postgres >/dev/null
DB_USER="$(docker exec hrb-postgres sh -lc 'printf %s "$POSTGRES_USER"')"
DB_NAME="$(docker exec hrb-postgres sh -lc 'printf %s "$POSTGRES_DB"')"
[ -n "$DB_USER" ] && [ -n "$DB_NAME" ] || { echo 'FAIL=POSTGRES_CONTAINER_ENV'; exit 65; }
docker exec hrb-postgres pg_isready -U "$DB_USER" -d "$DB_NAME" >/dev/null
echo POSTGRES=READY

MIGRATIONS=(
  drizzle/0006_source_ingestion_version_store.sql
  drizzle/0007_sector_operations_foundation.sql
  drizzle/0008_service_orchestration_postgresql.sql
  drizzle/0009_sector_workflows.sql
  drizzle/0010_owner_password_credential.sql
  drizzle/0011a_reconcile_legacy_incidents.sql
  drizzle/0011b_reconcile_legacy_shipments.sql
  drizzle/0011_sessions_and_user_status.sql
  drizzle/0012_tracking_incidents_insurance.sql
  drizzle/0013_customer_status.sql
  drizzle/0014_shipment_insurance_link.sql
  drizzle/0015_otp_codes.sql
  drizzle/0016_rbac_oauth_commercial_reg.sql
  drizzle/0017_tenant_settings_audit_chain.sql
  drizzle/0018_cargo_type_commercial_reg_vehicle_make.sql
  drizzle/0019_matching_tables.sql
  drizzle/0020_audit_readiness_tables.sql
  drizzle/0021_journal_approval.sql
)
for f in "${MIGRATIONS[@]}"; do [ -f "$f" ] || { echo "FAIL=MIGRATION_FILE_MISSING:$f"; exit 65; }; done

apply_migrations() {
  local target="$1" f
  for f in "${MIGRATIONS[@]}"; do
    echo "MIGRATION_APPLY=$(basename "$f")"
    docker exec -i hrb-postgres psql -X -v ON_ERROR_STOP=1 -U "$DB_USER" -d "$target" < "$f" >/dev/null
  done
}

schema_table_count() {
  docker exec hrb-postgres psql -X -U "$DB_USER" -d "$1" -Atqc "select count(*) from information_schema.tables where table_schema='public';"
}

assert_schema() {
  local target="$1" tables gates
  tables="$(schema_table_count "$target")"
  [ "$tables" -ge 90 ] || { echo "FAIL=SCHEMA_TABLE_COUNT:$target:$tables"; return 1; }
  gates="$(docker exec hrb-postgres psql -X -U "$DB_USER" -d "$target" -Atqc "select concat((select count(*) from information_schema.columns where table_schema='public' and table_name='tenants' and column_name='settings'),':',(select count(*) from information_schema.columns where table_schema='public' and table_name='audit_trail' and column_name='hash_chain'),':',(select count(*) from information_schema.columns where table_schema='public' and table_name='journal_entries' and column_name='approved_by'),':',(select count(*) from information_schema.tables where table_schema='public' and table_name='match_requests'),':',(select count(*) from information_schema.tables where table_schema='public' and table_name='reconciliation_items'),':',(select count(*) from information_schema.tables where table_schema='public' and table_name='documents'),':',(select count(*) from information_schema.tables where table_schema='public' and table_name='pending_events'));" )"
  [ "$gates" = '1:1:1:1:1:1:1' ] || { echo "FAIL=SCHEMA_GATES:$target:$gates"; return 1; }
  printf '%s' "$tables"
}

TS="$(date -u +%Y%m%dT%H%M%SZ)"
VERIFY_BACKUP="$BACKUP_DIR/predeploy-verify-${TS}-${REMOTE_SHA}.dump"
docker exec hrb-postgres pg_dump -U "$DB_USER" -d "$DB_NAME" -Fc > "$VERIFY_BACKUP"
test -s "$VERIFY_BACKUP"

TEST_DB="hrb_verify_$(date -u +%Y%m%d%H%M%S)_$$"
TEST_DB_CREATED=0
cleanup_test_db() {
  if [ "$TEST_DB_CREATED" -eq 1 ]; then
    docker exec hrb-postgres dropdb -U "$DB_USER" --if-exists "$TEST_DB" >/dev/null 2>&1 || true
  fi
}
trap cleanup_test_db EXIT
docker exec hrb-postgres createdb -U "$DB_USER" "$TEST_DB"
TEST_DB_CREATED=1
docker exec -i hrb-postgres pg_restore -U "$DB_USER" -d "$TEST_DB" --no-owner --no-privileges < "$VERIFY_BACKUP"
apply_migrations "$TEST_DB"
TEST_TABLES="$(assert_schema "$TEST_DB")"
TEST_DATABASE_URL="$(DATABASE_URL="$DATABASE_URL_VALUE" TEST_DB="$TEST_DB" node - <<'NODE'
const u = new URL(process.env.DATABASE_URL);
u.pathname = '/' + process.env.TEST_DB;
process.stdout.write(u.toString());
NODE
)"
DATABASE_URL="$TEST_DATABASE_URL" JWT_SECRET="$JWT_SECRET_VALUE" VITE_GOOGLE_MAPS_BROWSER_KEY="$MAP_BROWSER_KEY" GOOGLE_MAPS_SERVER_API_KEY="$MAP_SERVER_KEY" "$PNPM_BIN" test
echo DISPOSABLE_DATABASE_TESTS=PASS
echo "DISPOSABLE_TABLES=$TEST_TABLES"
docker exec hrb-postgres dropdb -U "$DB_USER" "$TEST_DB"
TEST_DB_CREATED=0
trap - EXIT

# External integration evidence. Never echo credential values and never make
# core cutover depend on human-controlled console activation.
MS_STATE=NOT_CONFIGURED
if printf '%s' "$MS_CLIENT_ID" | grep -Eq '^[0-9A-Fa-f-]{36}$' && printf '%s' "$MS_TENANT_ID" | grep -Eq '^[0-9A-Fa-f-]{36}$' && [ -n "$MS_CLIENT_SECRET" ]; then
  set +e
  MS_STATE="$(MICROSOFT_CLIENT_ID="$MS_CLIENT_ID" MICROSOFT_CLIENT_SECRET="$MS_CLIENT_SECRET" MICROSOFT_TENANT_ID="$MS_TENANT_ID" "$PNPM_BIN" exec tsx -e 'import { probeMicrosoftCredential } from "./server/_core/microsoftCredentialProbe.ts"; probeMicrosoftCredential(process.env.MICROSOFT_CLIENT_ID!, process.env.MICROSOFT_CLIENT_SECRET!, process.env.MICROSOFT_TENANT_ID!).then(r => { console.log(r.code); process.exit(r.credentialValid ? 0 : 3); });' 2>/dev/null)"
  set -e
fi
echo "MICROSOFT_CREDENTIAL_PROBE=$MS_STATE"

MAP_STATE=NOT_CONFIGURED
if [ -n "$MAP_SERVER_KEY" ]; then
  MAP_STATE="$(GOOGLE_MAPS_SERVER_API_KEY="$MAP_SERVER_KEY" node - <<'NODE'
const key = process.env.GOOGLE_MAPS_SERVER_API_KEY;
const u = new URL('https://maps.googleapis.com/maps/api/geocode/json');
u.searchParams.set('address','Riyadh, Saudi Arabia');
u.searchParams.set('key', key);
try {
  const r = await fetch(u, {signal: AbortSignal.timeout(10000)});
  const b = await r.json();
  console.log(typeof b.status === 'string' ? b.status : 'UNKNOWN');
} catch { console.log('NETWORK_ERROR'); }
NODE
)"
fi
echo "GOOGLE_MAPS_SERVER_PROBE=$MAP_STATE"

S3_STATE=PENDING_EXTERNAL_INPUT
S3_ALL=1
for name in HRB_S3_ENDPOINT HRB_S3_BUCKET HRB_S3_REGION HRB_S3_ACCESS_KEY_ID HRB_S3_SECRET_ACCESS_KEY; do
  [ -n "$(read_env "$name" || true)" ] || S3_ALL=0
done
[ "$S3_ALL" -eq 1 ] && S3_STATE=PRESENT
echo "S3_CONFIGURATION=$S3_STATE"

# Production starts here. Forward schema stays in place on later app failure.
SWITCHED=0
rollback_app_only() {
  local rc=$?
  trap - ERR
  echo ROLLBACK_TRIGGERED=YES
  if [ "$SWITCHED" -eq 1 ] && [ -n "$OLD_TARGET" ] && [ -d "$OLD_TARGET" ]; then
    ln -sfn "$OLD_TARGET" "$CURRENT.rollback"
    mv -Tf "$CURRENT.rollback" "$CURRENT"
    echo "ROLLBACK_APP_TARGET=$(basename "$OLD_TARGET")"
  fi
  systemctl daemon-reload >/dev/null 2>&1 || true
  systemctl start hrb-platform >/dev/null 2>&1 || true
  systemctl restart hrb-frontend >/dev/null 2>&1 || true
  echo ROLLBACK_DATABASE=NOT_ATTEMPTED
  exit "$rc"
}
trap rollback_app_only ERR

systemctl stop hrb-platform
CONNS=999
for _ in $(seq 1 20); do
  CONNS="$(docker exec hrb-postgres psql -X -U "$DB_USER" -d postgres -Atqc "select count(*) from pg_stat_activity where datname='${DB_NAME}' and pid <> pg_backend_pid();")"
  [ "$CONNS" = 0 ] && break
  sleep 1
done
[ "$CONNS" = 0 ] || { echo "FAIL=DATABASE_HAS_OTHER_CONNECTIONS:$CONNS"; false; }

CUTOVER_BACKUP="$BACKUP_DIR/predeploy-cutover-${TS}-${REMOTE_SHA}.dump"
docker exec hrb-postgres pg_dump -U "$DB_USER" -d "$DB_NAME" -Fc > "$CUTOVER_BACKUP"
test -s "$CUTOVER_BACKUP"
apply_migrations "$DB_NAME"
PROD_TABLES="$(assert_schema "$DB_NAME")"
echo "PRODUCTION_TABLES=$PROD_TABLES"

if [ "$REMOTE_SHA" != "$OLD_SHA" ]; then
  ln -sfn "$RELEASE" "$CURRENT.new"
  mv -Tf "$CURRENT.new" "$CURRENT"
  [ -z "$OLD_TARGET" ] || ln -sfn "$OLD_TARGET" "$PREVIOUS"
  SWITCHED=1
fi
mkdir -p /etc/systemd/system/hrb-frontend.service.d
cat > /etc/systemd/system/hrb-frontend.service.d/10-canonical.conf <<'EOF'
[Service]
Environment=HRB_FRONTEND_DIST=/opt/hrb-engine-current/dist/public
EOF
systemctl daemon-reload
systemctl start hrb-platform
systemctl restart hrb-frontend
systemctl is-active --quiet hrb-platform
systemctl is-active --quiet hrb-frontend

echo SERVICES=ACTIVE
PUBLIC_ROOT_CODE="$(curl -sS -o /tmp/hrb-public-root -w '%{http_code}' --max-time 12 https://hrb.it.com/)"
LOGIN_CODE="$(curl -sS -o /tmp/hrb-public-login -w '%{http_code}' --max-time 12 https://hrb.it.com/login)"
[ "$PUBLIC_ROOT_CODE" = 200 ] && [ "$LOGIN_CODE" = 200 ] || { echo "FAIL=PUBLIC_HTTP:$PUBLIC_ROOT_CODE:$LOGIN_CODE"; false; }
EXPECTED_JS="$(grep -oE '/assets/index-[A-Za-z0-9_-]+\.js' "$CURRENT/dist/public/index.html" | head -n1 || true)"
PUBLIC_JS="$(grep -oE '/assets/index-[A-Za-z0-9_-]+\.js' /tmp/hrb-public-root | head -n1 || true)"
[ -n "$EXPECTED_JS" ] && [ "$PUBLIC_JS" = "$EXPECTED_JS" ] || { echo 'FAIL=PUBLIC_BUNDLE_MISMATCH'; false; }

for path in /dashboard /workspace /command /tasks /live /reports /admin/platform /settings/activity-log /logistics/tracking /sectors/logistics/tracking /m/driver /m/client; do
  code="$(curl -sS -o /tmp/hrb-route -w '%{http_code}' --max-time 12 "https://hrb.it.com$path")"
  [ "$code" = 200 ] || { echo "FAIL=ROUTE:$path:$code"; false; }
done
ISOLATION_HTTP="$(curl -sS -o /dev/null -w '%{http_code}' --max-time 10 'https://hrb.it.com/api/trpc/drivers.list' || true)"
case "$ISOLATION_HTTP" in 401|403|412) ;; *) echo "FAIL=ISOLATION_GATE:$ISOLATION_HTTP"; false;; esac

LIVE_SHA="$(basename "$(readlink -f "$CURRENT")")"
[ "$LIVE_SHA" = "$REMOTE_SHA" ] || { echo "FAIL=LIVE_SHA_MISMATCH:$REMOTE_SHA:$LIVE_SHA"; false; }

trap - ERR
printf 'DEPLOY_RESULT=PASS\nVERIFIED_SHA=%s\nPREVIOUS_SHA=%s\nTYPECHECK=PASS\nSTATIC_AND_MOBILE_GATES=PASS\nBUILD=PASS\nPOSTGRES=READY\nDISPOSABLE_DATABASE_TESTS=PASS\nPRODUCTION_TABLES=%s\nSCHEMA_GATES=PASS\nMICROSOFT_CREDENTIAL_PROBE=%s\nGOOGLE_MAPS_SERVER_PROBE=%s\nS3_CONFIGURATION=%s\nHRB_PLATFORM=ACTIVE\nHRB_FRONTEND=ACTIVE\nPUBLIC_HTTP=%s\nPUBLIC_LOGIN_HTTP=%s\nPUBLIC_BUNDLE_MATCH=YES\nMOBILE_ROUTES=PASS\nISOLATION_HTTP=%s\nROLLBACK_GUARD=APP_ONLY\nBACKUP=%s\nVERIFIED_AT=%s\n' "$REMOTE_SHA" "$OLD_SHA" "$PROD_TABLES" "$MS_STATE" "$MAP_STATE" "$S3_STATE" "$PUBLIC_ROOT_CODE" "$LOGIN_CODE" "$ISOLATION_HTTP" "$(basename "$CUTOVER_BACKUP")" "$(date -Is)"
