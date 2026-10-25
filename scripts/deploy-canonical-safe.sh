#!/usr/bin/env bash
set -Eeuo pipefail

# HRB canonical deployment for HRB705, invoked by n8n or the quota-independent SSH fallback.
# Core guarantees:
# - secrets are never printed;
# - build/tests/disposable DB gates run before production changes;
# - migrations are applied sequentially, never wrapped in an extra transaction;
# - rollback after migration is application-only: production DB is never dropped/restored automatically;
# - optional external integrations are reported as degraded/pending without blocking a healthy core release.

DEPLOY_STARTED_MS="$(date +%s%3N)"
LOCK=/var/lock/hrb-autodeploy.lock
exec 9>"$LOCK"
flock -w 120 9 || { echo 'FAIL=DEPLOY_LOCK_TIMEOUT'; exit 64; }

REPO="${HRB_REPO_DIR:-/opt/hrb-engine}"
BRANCH="${HRB_CANONICAL_BRANCH:-hrb-phase3-orchestration}"
RELEASES="${HRB_RELEASES_DIR:-/opt/hrb-engine-releases}"
CURRENT="${HRB_CURRENT_LINK:-/opt/hrb-engine-current}"
PREVIOUS="${HRB_PREVIOUS_LINK:-/opt/hrb-engine-previous}"
BACKUP_DIR="${HRB_BACKUP_DIR:-/var/backups/hrb}"
mkdir -p "$RELEASES" "$BACKUP_DIR"
chmod 700 "$BACKUP_DIR"
umask 077

read_env() {
  local name="$1" line val f
  for f in /etc/hrb/hrb-platform-canonical.env /etc/hrb/env.production /root/.hrb-link-secrets /etc/hrb/hrb-external-services.env /etc/environment; do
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
OWNER_EMAILS="$(read_env OWNER_MICROSOFT_EMAILS || true)"
DEFAULT_TENANT_ID="$(read_env DEFAULT_TENANT_ID || true)"
HRB_ENCRYPTION_KEY_VALUE="$(read_env HRB_ENCRYPTION_KEY || true)"
HRB_SECRET_ENCRYPTION_KEY_VALUE="$(read_env HRB_SECRET_ENCRYPTION_KEY || true)"
OWNER_EXECUTION_N8N_URL="$(read_env HRB_OWNER_EXECUTION_N8N_URL || true)"
OWNER_EXECUTION_N8N_TOKEN="$(read_env HRB_OWNER_EXECUTION_N8N_TOKEN || true)"
OWNER_EXECUTION_ENABLED="$(read_env HRB_OWNER_EXECUTION_ENABLED || true)"

[ "${#JWT_SECRET_VALUE}" -ge 32 ] || { echo 'FAIL=JWT_SECRET_NOT_READY'; exit 65; }
printf '%s' "$DATABASE_URL_VALUE" | grep -Eq '^postgres(ql)?://' || { echo 'FAIL=DATABASE_URL_NOT_POSTGRESQL'; exit 65; }
printf '%s' "$HRB_ENCRYPTION_KEY_VALUE" | grep -Eq '^[0-9A-Fa-f]{64}$' || { echo 'FAIL=HRB_ENCRYPTION_KEY_NOT_READY'; exit 65; }
printf '%s' "$HRB_SECRET_ENCRYPTION_KEY_VALUE" | grep -Eq '^[0-9A-Fa-f]{64}$' || { echo 'FAIL=HRB_SECRET_ENCRYPTION_KEY_NOT_READY'; exit 65; }
echo 'SECRET_ENCRYPTION_KEYS=READY'
echo 'RUNTIME_PREFLIGHT=PASS'
for name in HRB_OWNER_EXECUTION_N8N_URL HRB_OWNER_EXECUTION_N8N_TOKEN HRB_OWNER_EXECUTION_ENABLED; do
  case "$name" in
    HRB_OWNER_EXECUTION_N8N_URL) value="$OWNER_EXECUTION_N8N_URL" ;;
    HRB_OWNER_EXECUTION_N8N_TOKEN) value="$OWNER_EXECUTION_N8N_TOKEN" ;;
    HRB_OWNER_EXECUTION_ENABLED) value="$OWNER_EXECUTION_ENABLED" ;;
  esac
  [ -n "$value" ] && echo "$name=PRESENT" || echo "$name=MISSING"
done
if [ -n "$OWNER_EXECUTION_N8N_URL" ] && [ -n "$OWNER_EXECUTION_N8N_TOKEN" ] && [ "$OWNER_EXECUTION_ENABLED" = 'true' ]; then
  OWNER_EXECUTION_CHANNEL=EXECUTION_READY
else
  OWNER_EXECUTION_CHANNEL=AUTH_REQUIRED
fi
echo "N8N_OWNER_EXECUTION_CHANNEL=$OWNER_EXECUTION_CHANNEL"

MAP_BROWSER_READY=0
MAP_SERVER_READY=0
printf '%s' "$MAP_BROWSER_KEY" | grep -Eq '^AIza[0-9A-Za-z_-]{35}$' && MAP_BROWSER_READY=1 || true
printf '%s' "$MAP_SERVER_KEY" | grep -Eq '^AIza[0-9A-Za-z_-]{35}$' && MAP_SERVER_READY=1 || true
[ "$MAP_BROWSER_READY" -eq 1 ] && echo 'MAP_BROWSER_CONFIGURATION=PRESENT' || echo 'MAP_BROWSER_CONFIGURATION=PENDING_EXTERNAL_INPUT'
[ "$MAP_SERVER_READY" -eq 1 ] && echo 'MAP_SERVER_CONFIGURATION=PRESENT' || echo 'MAP_SERVER_CONFIGURATION=PENDING_EXTERNAL_INPUT'

S3_READY=1
for name in HRB_S3_ENDPOINT HRB_S3_BUCKET HRB_S3_REGION HRB_S3_ACCESS_KEY_ID HRB_S3_SECRET_ACCESS_KEY; do
  [ -n "$(read_env "$name" || true)" ] || S3_READY=0
done
[ "$S3_READY" -eq 1 ] && echo 'S3_CONFIGURATION=PRESENT' || echo 'S3_CONFIGURATION=PENDING_EXTERNAL_INPUT'

refresh_canonical_ref() {
  # Never certify a candidate from a potentially stale server-side tracking ref.
  # Fetch is intentionally fail-closed: a deployment without fresh origin evidence must stop.
  git -C "$REPO" fetch --quiet --no-tags origin "$BRANCH"
  git -C "$REPO" rev-parse --verify "refs/remotes/origin/$BRANCH^{commit}"
}

REMOTE_SHA="$(refresh_canonical_ref)"
RELEASE="$(pwd -P)"
HEAD_SHA="$(git rev-parse HEAD)"
[ "$HEAD_SHA" = "$REMOTE_SHA" ] || { echo "FAIL=RELEASE_SHA_MISMATCH:$HEAD_SHA:$REMOTE_SHA"; exit 65; }
case "$RELEASE" in "$RELEASES"/*) ;; *) echo 'FAIL=RELEASE_PATH_OUTSIDE_RELEASES'; exit 65;; esac
OLD_TARGET="$(readlink -f "$CURRENT" 2>/dev/null || true)"
[ "$RELEASE" != "$OLD_TARGET" ] || { echo 'FAIL=ACTIVE_RELEASE_REBUILD_FORBIDDEN'; exit 65; }
DEPLOYED_SHA="$(git -C "${OLD_TARGET:-/nonexistent}" rev-parse HEAD 2>/dev/null || printf UNKNOWN)"
echo "CANDIDATE_SHA=$REMOTE_SHA"
echo "PREVIOUS_DEPLOYED_SHA=$DEPLOYED_SHA"
node scripts/verify-release-identity.mjs "$RELEASE" "$REMOTE_SHA"

PNPM_BIN="$(command -v pnpm || true)"
[ -n "$PNPM_BIN" ] || PNPM_BIN=/root/.local/share/pnpm/pnpm
[ -x "$PNPM_BIN" ] || { echo 'FAIL=PNPM_NOT_AVAILABLE'; exit 62; }
rm -rf -- node_modules dist
CI=1 NODE_ENV=development "$PNPM_BIN" install --frozen-lockfile --prod=false
[ -f node_modules/@types/node/package.json ] || { echo 'FAIL=NODE_TYPES_MISSING_AFTER_INSTALL'; exit 66; }
[ -f node_modules/vite/client.d.ts ] || { echo 'FAIL=VITE_CLIENT_MISSING_AFTER_INSTALL'; exit 66; }
"$PNPM_BIN" check
echo 'TYPECHECK=PASS'
node --test scripts/verify-workflow-startup.test.mjs
node --test scripts/verify-release-identity.test.mjs
node --test scripts/deploy-rollback.test.mjs
node scripts/verify-workflow-startup.mjs
node --test scripts/verify-postgresql-contract.test.mjs
node scripts/verify-postgresql-contract.mjs
echo 'STATIC_CONTRACT_GATES=PASS'

BUILD_STARTED_MS="$(date +%s%3N)"
VITE_GOOGLE_MAPS_BROWSER_KEY="$MAP_BROWSER_KEY" "$PNPM_BIN" build
test -f dist/index.js
test -d dist/public
test -f dist/smart-edge/hrb-smart-edge.mjs
test -f dist/smart-edge/hrb-camera-recovery.mjs
test -f dist/smart-edge/package.json
BUILD_FINISHED_MS="$(date +%s%3N)"
BUILD_DURATION_MS="$((BUILD_FINISHED_MS - BUILD_STARTED_MS))"
SERVER_BUNDLE_BYTES="$(stat -c%s dist/index.js)"
SERVER_BUNDLE_SHA256="$(sha256sum dist/index.js | awk '{print $1}')"
SMART_EDGE_BUNDLE_SHA256="$(sha256sum dist/smart-edge/hrb-smart-edge.mjs | awk '{print $1}')"
CAMERA_RECOVERY_BUNDLE_SHA256="$(sha256sum dist/smart-edge/hrb-camera-recovery.mjs | awk '{print $1}')"
echo "BUILD_DURATION_MS=$BUILD_DURATION_MS"
echo "SERVER_BUNDLE_BYTES=$SERVER_BUNDLE_BYTES"
echo "SERVER_BUNDLE_SHA256=$SERVER_BUNDLE_SHA256"
echo "SMART_EDGE_BUNDLE_SHA256=$SMART_EDGE_BUNDLE_SHA256"
echo "CAMERA_RECOVERY_BUNDLE_SHA256=$CAMERA_RECOVERY_BUNDLE_SHA256"

chmod a+rx "$RELEASE"
chmod -R a+rX dist node_modules
RUNTIME_USER="$(systemctl show hrb-platform -p User --value 2>/dev/null || true)"
[ -n "$RUNTIME_USER" ] || RUNTIME_USER=root
runuser -u "$RUNTIME_USER" -- test -r "$RELEASE/dist/index.js" || { echo 'FAIL=RUNTIME_ARTIFACT_NOT_READABLE'; exit 66; }
runuser -u "$RUNTIME_USER" -- test -r "$RELEASE/dist/smart-edge/hrb-smart-edge.mjs" || { echo 'FAIL=SMART_EDGE_ARTIFACT_NOT_READABLE'; exit 66; }
runuser -u "$RUNTIME_USER" -- test -r "$RELEASE/dist/smart-edge/hrb-camera-recovery.mjs" || { echo 'FAIL=CAMERA_RECOVERY_ARTIFACT_NOT_READABLE'; exit 66; }
echo 'RUNTIME_ARTIFACT_PERMISSIONS=PASS'
echo 'BUILD=PASS'

if [ "$MAP_BROWSER_READY" -eq 1 ]; then
  if VITE_GOOGLE_MAPS_BROWSER_KEY="$MAP_BROWSER_KEY" node - <<'NODE'
const fs = require('fs');
const path = require('path');
const needle = process.env.VITE_GOOGLE_MAPS_BROWSER_KEY;
let found = false;
function walk(dir) {
  for (const name of fs.readdirSync(dir)) {
    const p = path.join(dir, name);
    const st = fs.statSync(p);
    if (st.isDirectory()) walk(p);
    else if (/\.(js|html)$/.test(name) && fs.readFileSync(p, 'utf8').includes(needle)) found = true;
  }
}
walk('dist/public');
process.exit(found ? 0 : 1);
NODE
  then
    echo 'MAP_BROWSER_BUILD_BINDING=PASS'
  else
    echo 'FAIL=MAP_BROWSER_BUILD_BINDING'
    exit 66
  fi
else
  echo 'MAP_BROWSER_BUILD_BINDING=PENDING_EXTERNAL_INPUT'
fi

docker inspect hrb-postgres >/dev/null
DB_USER="$(docker exec hrb-postgres sh -lc 'printf %s "$POSTGRES_USER"')"
DB_NAME="$(docker exec hrb-postgres sh -lc 'printf %s "$POSTGRES_DB"')"
[ -n "$DB_USER" ] && [ -n "$DB_NAME" ] || { echo 'FAIL=POSTGRES_CONTAINER_ENV'; exit 65; }
docker exec hrb-postgres pg_isready -U "$DB_USER" -d "$DB_NAME" >/dev/null
echo 'POSTGRES=READY'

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
  drizzle/0022_ai_provider_governance_columns.sql
  drizzle/0023_api_key_persistence.sql
  drizzle/0024_shipment_structured_fields.sql
  drizzle/0025_owner_real_data_admission.sql
  drizzle/0026_ingestion_core_staging.sql
  drizzle/0027_sector_intake_completeness.sql
  drizzle/0028_hr_operational_hardening.sql
  drizzle/0028_owner_renter_domain.sql
  drizzle/0029_audit_trail_append_only.sql
  drizzle/0030_owner_execution_bridge.sql
  drizzle/0031_trust_ledger_decision_pulse.sql
  drizzle/0032_decision_execution_independent_approval.sql
  drizzle/0033_manufacturing_agriculture_intake_foundation.sql
  drizzle/0034_smart_edge_acquisition.sql
  drizzle/0035_external_customer_access.sql
  drizzle/0036_tenant_scope_system_admin.sql
  drizzle/0037_inventory_tenant_foreign_keys.sql
  drizzle/0038_customer_real_data_fields.sql
  drizzle/0039_zero_friction_onboarding.sql
  drizzle/0040_sector_template_setup_engine.sql
  drizzle/0041_onboarding_tenant_integrity.sql
  drizzle/0042_flexible_data_onboarding.sql
  drizzle/0043_owner_smart_read_layer.sql
  drizzle/0044_operational_event_connector_layer.sql
  drizzle/0045_retail_operational_controls.sql
  drizzle/0046_retail_purchase_workflow.sql
  drizzle/0047_retail_connector_contracts.sql
  drizzle/0048_retail_connector_provider_catalog.sql
  drizzle/0049_owner_account_and_ai_control_plane.sql
  drizzle/0050_ai_usage_pricing_modes.sql
  drizzle/0051_supermarket_operational_closure.sql
  drizzle/0052_retail_closure_partner_api.sql
  drizzle/0053_retail_closure_evidence_immutability.sql
  drizzle/0054_zero_touch_visual_operations.sql
  drizzle/0055_dynamic_capability_kernel.sql
  drizzle/0056_loyalty_ledger.sql
  drizzle/0057_support_bridge.sql
  drizzle/0058_emergency_pos_retro_inventory.sql
  drizzle/0059_retail_emergency_keyboard_wedge.sql
  drizzle/0060_ai_business_service_actions.sql
  drizzle/0061_smart_capture.sql
  drizzle/0062_operations_orchestrator_persistence.sql
  drizzle/0063_smart_capture_spatial_engine.sql
  drizzle/0064_site_device_operations.sql
  drizzle/0065_operational_alert_engine.sql
  drizzle/0066_native_mobile_devices.sql
  drizzle/0067_owner_maintenance.sql
  drizzle/0068_evidence_sensor_automation.sql
  drizzle/0069_site_live_links.sql
  drizzle/0070_retail_goods_receipt_idempotency.sql
  drizzle/0071_whatsapp_business_inbox.sql
  drizzle/0072_device_zone_inventory.sql
  drizzle/0073_smart_capture_qr_invites.sql
  drizzle/0074_smart_capture_multipart_uploads.sql
  drizzle/0075_site_live_recordings.sql
  drizzle/0076_sensor_event_inbox.sql
  drizzle/0077_commerce_order_inbox.sql
  drizzle/0078_whatsapp_account_identity.sql
  drizzle/0079_site_recording_delete_lease.sql
  drizzle/0080_sensor_event_active_scope.sql
)
for f in "${MIGRATIONS[@]}"; do [ -f "$f" ] || { echo "FAIL=MIGRATION_FILE_MISSING:$f"; exit 65; }; done

apply_migrations_sequentially() {
  local target_db="$1" f
  for f in "${MIGRATIONS[@]}"; do
    echo "MIGRATION_APPLY=$(basename "$f")"
    docker exec -i hrb-postgres psql -X -v ON_ERROR_STOP=1 -U "$DB_USER" -d "$target_db" < "$f" >/dev/null
  done
}

assert_schema() {
  local target_db="$1" tables gates ai_provider_required_columns api_key_required_columns shipment_required_columns owner_admission_required_tables intake_tables sector_intake_tables manufacturing_agriculture_tables smart_edge_tables smart_edge_constraints external_customer_access_table hr_columns owner_execution_table owner_execution_columns audit_append_only_trigger decision_pulse_tables trust_ledger_append_only_trigger
  tables="$(docker exec hrb-postgres psql -X -U "$DB_USER" -d "$target_db" -Atqc "select count(*) from information_schema.tables where table_schema='public';")"
  [ "$tables" -ge 118 ] || { echo "FAIL=SCHEMA_TABLE_COUNT:$target_db:$tables"; return 1; }
  gates="$(docker exec hrb-postgres psql -X -U "$DB_USER" -d "$target_db" -Atqc "select concat((select count(*) from information_schema.columns where table_schema='public' and table_name='tenants' and column_name='settings'),':',(select count(*) from information_schema.columns where table_schema='public' and table_name='audit_trail' and column_name='hash_chain'),':',(select count(*) from information_schema.columns where table_schema='public' and table_name='journal_entries' and column_name='approved_by'),':',(select count(*) from information_schema.tables where table_schema='public' and table_name='match_requests'),':',(select count(*) from information_schema.tables where table_schema='public' and table_name='reconciliation_items'),':',(select count(*) from information_schema.tables where table_schema='public' and table_name='documents'),':',(select count(*) from information_schema.tables where table_schema='public' and table_name='pending_events'));" )"
  [ "$gates" = '1:1:1:1:1:1:1' ] || { echo "FAIL=SCHEMA_GATES:$target_db:$gates"; return 1; }
  ai_provider_required_columns="$(docker exec hrb-postgres psql -X -U "$DB_USER" -d "$target_db" -Atqc "select count(*) from information_schema.columns where table_schema='public' and table_name='ai_providers' and column_name in ('display_name','monthly_budget_sar');")"
  [ "$ai_provider_required_columns" = '2' ] || { echo "FAIL=AI_PROVIDER_SCHEMA:$target_db:$ai_provider_required_columns"; return 1; }
  api_key_required_columns="$(docker exec hrb-postgres psql -X -U "$DB_USER" -d "$target_db" -Atqc "select count(*) from information_schema.columns where table_schema='public' and table_name='api_keys' and column_name in ('key_prefix','provider','environment','rate_limit','encrypted_key','rotation_count');")"
  [ "$api_key_required_columns" = '6' ] || { echo "FAIL=API_KEY_SCHEMA:$target_db:$api_key_required_columns"; return 1; }
  shipment_required_columns="$(docker exec hrb-postgres psql -X -U "$DB_USER" -d "$target_db" -Atqc "select count(*) from information_schema.columns where table_schema='public' and table_name='shipments' and column_name in ('origin_city','origin_address','origin_lat','origin_lng','destination_city','destination_address','destination_lat','destination_lng','cargo_description','pieces_count','price');")"
  [ "$shipment_required_columns" = '11' ] || { echo "FAIL=SHIPMENT_SCHEMA:$target_db:$shipment_required_columns"; return 1; }
  owner_admission_required_tables="$(docker exec hrb-postgres psql -X -U "$DB_USER" -d "$target_db" -Atqc "select count(*) from information_schema.tables where table_schema='public' and table_name in ('owner_data_admissions','owner_onboarding_drafts');")"
  [ "$owner_admission_required_tables" = '2' ] || { echo "FAIL=OWNER_ADMISSION_SCHEMA:$target_db:$owner_admission_required_tables"; return 1; }
  intake_tables="$(docker exec hrb-postgres psql -X -U "$DB_USER" -d "$target_db" -Atqc "select count(*) from information_schema.tables where table_schema='public' and table_name in ('intake_batches','intake_staging_records','intake_mapping_rules','intake_reconciliation_runs','intake_audit_log','intake_canonical_writes');")"
  [ "$intake_tables" = '6' ] || { echo "FAIL=INGESTION_CORE_SCHEMA:$target_db:$intake_tables"; return 1; }
  sector_intake_tables="$(docker exec hrb-postgres psql -X -U "$DB_USER" -d "$target_db" -Atqc "select count(*) from information_schema.tables where table_schema='public' and table_name in ('trip_events','cold_chain_profiles','delivery_evidence','payments');")"
  [ "$sector_intake_tables" = '4' ] || { echo "FAIL=SECTOR_INTAKE_SCHEMA:$target_db:$sector_intake_tables"; return 1; }
  manufacturing_agriculture_tables="$(docker exec hrb-postgres psql -X -U "$DB_USER" -d "$target_db" -Atqc "select count(*) from information_schema.tables where table_schema='public' and table_name in ('manufacturing_products','production_batches','farm_fields','crop_cycles');")"
  [ "$manufacturing_agriculture_tables" = '4' ] || { echo "FAIL=MANUFACTURING_AGRICULTURE_SCHEMA:$target_db:$manufacturing_agriculture_tables"; return 1; }
  smart_edge_tables="$(docker exec hrb-postgres psql -X -U "$DB_USER" -d "$target_db" -Atqc "select count(*) from information_schema.tables where table_schema='public' and table_name in ('smart_edge_connections','smart_edge_batches','smart_edge_quarantine','smart_edge_audit_log');")"
  [ "$smart_edge_tables" = '4' ] || { echo "FAIL=SMART_EDGE_SCHEMA:$target_db:$smart_edge_tables"; return 1; }
  smart_edge_constraints="$(docker exec hrb-postgres psql -X -U "$DB_USER" -d "$target_db" -Atqc "select count(*) from pg_constraint where conname in ('smart_edge_batches_edge_fk','smart_edge_batches_unique_sequence','smart_edge_batches_unique_fingerprint','smart_edge_batches_unique_intake');")"
  [ "$smart_edge_constraints" = '4' ] || { echo "FAIL=SMART_EDGE_CONSTRAINTS:$target_db:$smart_edge_constraints"; return 1; }
  external_customer_access_table="$(docker exec hrb-postgres psql -X -U "$DB_USER" -d "$target_db" -Atqc "select count(*) from information_schema.tables where table_schema='public' and table_name='external_customer_access';")"
  [ "$external_customer_access_table" = '1' ] || { echo "FAIL=EXTERNAL_CUSTOMER_ACCESS_SCHEMA:$target_db:$external_customer_access_table"; return 1; }
  hr_columns="$(docker exec hrb-postgres psql -X -U "$DB_USER" -d "$target_db" -Atqc "select count(*) from information_schema.columns where table_schema='public' and table_name='employees' and column_name in ('employee_no','name_en','national_id','job_title','department','hire_date','email');")"
  [ "$hr_columns" = '7' ] || { echo "FAIL=HR_OPERATIONAL_SCHEMA:$target_db:$hr_columns"; return 1; }
  owner_execution_table="$(docker exec hrb-postgres psql -X -U "$DB_USER" -d "$target_db" -Atqc "select count(*) from information_schema.tables where table_schema='public' and table_name='owner_execution_requests';")"
  [ "$owner_execution_table" = '1' ] || { echo "FAIL=OWNER_EXECUTION_TABLE:$target_db:$owner_execution_table"; return 1; }
  owner_execution_columns="$(docker exec hrb-postgres psql -X -U "$DB_USER" -d "$target_db" -Atqc "select count(*) from information_schema.columns where table_schema='public' and table_name='owner_execution_requests' and column_name in ('request_id','tenant_id','decision_id','owner_user_id','operation_class','status','task_sha256','attempt_count','max_attempts','recovery_state','receipt','independent_approval_at');")"
  [ "$owner_execution_columns" = '12' ] || { echo "FAIL=OWNER_EXECUTION_SCHEMA:$target_db:$owner_execution_columns"; return 1; }
  audit_append_only_trigger="$(docker exec hrb-postgres psql -X -U "$DB_USER" -d "$target_db" -Atqc "select count(*) from pg_trigger where tgname='audit_trail_append_only_guard' and tgrelid='audit_trail'::regclass and not tgisinternal;")"
  [ "$audit_append_only_trigger" = '1' ] || { echo "FAIL=AUDIT_APPEND_ONLY_TRIGGER:$target_db:$audit_append_only_trigger"; return 1; }
  decision_pulse_tables="$(docker exec hrb-postgres psql -X -U "$DB_USER" -d "$target_db" -Atqc "select count(*) from information_schema.tables where table_schema='public' and table_name in ('trust_ledger_entries','decision_pulse_cases','decision_pulse_gate_runs','decision_pulse_proposals');")"
  [ "$decision_pulse_tables" = '4' ] || { echo "FAIL=DECISION_PULSE_SCHEMA:$target_db:$decision_pulse_tables"; return 1; }
  trust_ledger_append_only_trigger="$(docker exec hrb-postgres psql -X -U "$DB_USER" -d "$target_db" -Atqc "select count(*) from pg_trigger where tgname='trust_ledger_entries_append_only_guard' and tgrelid='trust_ledger_entries'::regclass and not tgisinternal;")"
  [ "$trust_ledger_append_only_trigger" = '1' ] || { echo "FAIL=TRUST_LEDGER_APPEND_ONLY_TRIGGER:$target_db:$trust_ledger_append_only_trigger"; return 1; }
  printf '%s' "$tables"
}

TS="$(date -u +%Y%m%dT%H%M%SZ)"
VERIFY_BACKUP="$BACKUP_DIR/predeploy-verify-${TS}-${REMOTE_SHA}.dump"
docker exec hrb-postgres pg_dump -U "$DB_USER" -d "$DB_NAME" --schema-only -Fc > "$VERIFY_BACKUP"
test -s "$VERIFY_BACKUP"
# Keep the disposable test database distinguishable from production for all fail-closed integration suites.
TEST_DB="hrb_test_verify_$(date -u +%Y%m%d%H%M%S)_$$"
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
apply_migrations_sequentially "$TEST_DB"
TEST_TABLES="$(assert_schema "$TEST_DB")"
bash scripts/assert-latest-canonical-schema.sh "$DB_USER" "$TEST_DB"
TEST_DATABASE_URL="$(DATABASE_URL="$DATABASE_URL_VALUE" TEST_DB="$TEST_DB" node - <<'NODE'
const u = new URL(process.env.DATABASE_URL);
u.pathname = '/' + process.env.TEST_DB;
process.stdout.write(u.toString());
NODE
)"
TEST_STARTED_MS="$(date +%s%3N)"
DATABASE_URL="$TEST_DATABASE_URL" JWT_SECRET="$JWT_SECRET_VALUE" DEFAULT_TENANT_ID="$DEFAULT_TENANT_ID" VITE_GOOGLE_MAPS_BROWSER_KEY="$MAP_BROWSER_KEY" GOOGLE_MAPS_SERVER_API_KEY="$MAP_SERVER_KEY" "$PNPM_BIN" test
TEST_FINISHED_MS="$(date +%s%3N)"
TEST_DURATION_MS="$((TEST_FINISHED_MS - TEST_STARTED_MS))"
echo 'DISPOSABLE_DATABASE_TESTS=PASS'
echo "DISPOSABLE_TABLES=$TEST_TABLES"
echo "FULL_TEST_DURATION_MS=$TEST_DURATION_MS"
docker exec hrb-postgres dropdb -U "$DB_USER" "$TEST_DB"
TEST_DB_CREATED=0
trap - EXIT

MS_CREDENTIAL_VALID=0
MS_CREDENTIAL_STATE=NOT_CONFIGURED
if printf '%s' "$MS_CLIENT_ID" | grep -Eq '^[0-9A-Fa-f]{8}-[0-9A-Fa-f]{4}-[1-5][0-9A-Fa-f]{3}-[89ABab][0-9A-Fa-f]{3}-[0-9A-Fa-f]{12}$' \
  && printf '%s' "$MS_TENANT_ID" | grep -Eq '^[0-9A-Fa-f]{8}-[0-9A-Fa-f]{4}-[1-5][0-9A-Fa-f]{3}-[89ABab][0-9A-Fa-f]{3}-[0-9A-Fa-f]{12}$' \
  && [ -n "$MS_CLIENT_SECRET" ] && printf '%s' "$OWNER_EMAILS" | grep -q '@'; then
  set +e
  MS_CREDENTIAL_STATE="$(MICROSOFT_CLIENT_ID="$MS_CLIENT_ID" MICROSOFT_CLIENT_SECRET="$MS_CLIENT_SECRET" MICROSOFT_TENANT_ID="$MS_TENANT_ID" "$PNPM_BIN" exec tsx -e 'import { probeMicrosoftCredential } from "./server/_core/microsoftCredentialProbe.ts"; probeMicrosoftCredential(process.env.MICROSOFT_CLIENT_ID!, process.env.MICROSOFT_CLIENT_SECRET!, process.env.MICROSOFT_TENANT_ID!).then(r => { console.log(r.code); process.exit(r.credentialValid ? 0 : 3); });' 2>/dev/null)"
  MS_RC=$?
  set -e
  [ "$MS_RC" -eq 0 ] && MS_CREDENTIAL_VALID=1
fi
echo "MICROSOFT_CREDENTIAL_PROBE=$MS_CREDENTIAL_STATE"

MAP_SERVER_STATE=NOT_CONFIGURED
if [ "$MAP_SERVER_READY" -eq 1 ]; then
  set +e
  MAP_PROBE_STATUS="$(GOOGLE_MAPS_SERVER_API_KEY="$MAP_SERVER_KEY" node - <<'NODE'
const key = process.env.GOOGLE_MAPS_SERVER_API_KEY;
const url = new URL('https://maps.googleapis.com/maps/api/geocode/json');
url.searchParams.set('address', 'Riyadh, Saudi Arabia');
url.searchParams.set('key', key);
fetch(url, { signal: AbortSignal.timeout(10000) })
  .then(r => r.json())
  .then(body => {
    const s = typeof body.status === 'string' ? body.status : 'UNKNOWN';
    console.log(s);
    process.exit(s === 'OK' || s === 'ZERO_RESULTS' ? 0 : 3);
  })
  .catch(() => { console.log('NETWORK_UNREACHABLE'); process.exit(3); });
NODE
)"
  MAP_RC=$?
  set -e
  MAP_SERVER_STATE="${MAP_PROBE_STATUS:-UNKNOWN}"
  if [ "$MAP_RC" -eq 0 ]; then
    echo "GOOGLE_MAPS_SERVER_PROBE=$MAP_SERVER_STATE"
  else
    echo "GOOGLE_MAPS_SERVER_PROBE=DEGRADED_$MAP_SERVER_STATE"
    MAP_SERVER_STATE="DEGRADED_$MAP_SERVER_STATE"
  fi
else
  echo 'GOOGLE_MAPS_SERVER_PROBE=NOT_CONFIGURED'
fi

node scripts/verify-release-identity.mjs "$RELEASE" "$REMOTE_SHA" "$SERVER_BUNDLE_SHA256"

if [ "${HRB_DEPLOY_PRECHECK_ONLY:-false}" = 'true' ]; then
  printf 'PRECHECK_RESULT=PASS\nCANDIDATE_SHA=%s\nTYPECHECK=PASS\nBUILD=PASS\nDISPOSABLE_DATABASE_TESTS=PASS\nEXTERNAL_CUSTOMER_ACCESS_SCHEMA=PASS\nLATEST_CANONICAL_MIGRATIONS=PASS\nRETAIL_CLOSURE_SCHEMA=PASS\nAI_BUSINESS_SERVICES_SCHEMA=PASS\nOPERATIONS_ORCHESTRATOR_SCHEMA=PASS\nLATEST_SCHEMA_THROUGH=0080\n' "$REMOTE_SHA"
  exit 0
fi

SWITCHED=0
rollback_app_only() {
  local rc=$?
  trap - ERR
  echo 'ROLLBACK_TRIGGERED=YES'
  if [ "$SWITCHED" -eq 1 ] && [ -n "$OLD_TARGET" ] && [ -d "$OLD_TARGET" ]; then
    ln -sfn "$OLD_TARGET" "$CURRENT.rollback"
    mv -Tf "$CURRENT.rollback" "$CURRENT"
    echo "ROLLBACK_APP_TARGET=$(basename "$OLD_TARGET")"
  fi
  systemctl daemon-reload >/dev/null 2>&1 || true
  systemctl start hrb-platform >/dev/null 2>&1 || true
  systemctl restart hrb-frontend >/dev/null 2>&1 || true
  echo 'ROLLBACK_DATABASE=NOT_ATTEMPTED_FORWARD_MIGRATIONS_LEFT_IN_PLACE'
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
apply_migrations_sequentially "$DB_NAME"
PROD_TABLES="$(assert_schema "$DB_NAME")"
bash scripts/assert-latest-canonical-schema.sh "$DB_USER" "$DB_NAME"
echo "PRODUCTION_TABLES=$PROD_TABLES"

MICROSOFT_PROVIDER_STATE=PENDING_TENANT_PROVISIONING
if [ "$MS_CREDENTIAL_VALID" -eq 0 ]; then
  MICROSOFT_PROVIDER_STATE="PENDING_${MS_CREDENTIAL_STATE}"
elif [ -n "$DEFAULT_TENANT_ID" ] && [ "$DEFAULT_TENANT_ID" != 'default' ]; then
  TENANT_EXISTS="$(docker exec hrb-postgres psql -X -U "$DB_USER" -d "$DB_NAME" -Atqc "select count(*) from tenants where id = :'tenant_id';" -v tenant_id="$DEFAULT_TENANT_ID")"
  if [ "$TENANT_EXISTS" = 1 ]; then
    docker exec -i hrb-postgres psql -X -v ON_ERROR_STOP=1 -U "$DB_USER" -d "$DB_NAME" -v tenant_id="$DEFAULT_TENANT_ID" -v ms_client_id="$MS_CLIENT_ID" -v ms_tenant_id="$MS_TENANT_ID" >/dev/null <<'SQL'
INSERT INTO oauth_providers
  (tenant_id, provider, client_id, tenant_azure_id, redirect_uri, scopes, is_enabled,
   allow_personal_accounts, allow_org_accounts, updated_at)
VALUES
  (:'tenant_id', 'microsoft', :'ms_client_id', :'ms_tenant_id',
   'https://hrb.it.com/api/auth/microsoft/callback', 'openid profile email User.Read', true,
   false, true, now())
ON CONFLICT (tenant_id, provider) DO UPDATE SET
  client_id = EXCLUDED.client_id,
  tenant_azure_id = EXCLUDED.tenant_azure_id,
  redirect_uri = EXCLUDED.redirect_uri,
  scopes = EXCLUDED.scopes,
  is_enabled = true,
  allow_personal_accounts = false,
  allow_org_accounts = true,
  updated_at = now();
SQL
    MICROSOFT_PROVIDER_STATE=CONFIGURED
  fi
fi
echo "MICROSOFT_PROVIDER=$MICROSOFT_PROVIDER_STATE"

if [ "$RELEASE" != "$OLD_TARGET" ]; then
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
wait_for_service_active() {
  local unit="$1"
  local marker="$2"
  local state=""
  for _ in $(seq 1 30); do
    state="$(systemctl is-active "$unit" 2>/dev/null || true)"
    if [ "$state" = active ]; then
      echo "$marker=ACTIVE"
      return 0
    fi
    [ "$state" = failed ] && break
    sleep 1
  done
  state="$(systemctl is-active "$unit" 2>/dev/null || true)"
  echo "FAIL=${marker}_SERVICE_STATE:${state:-unknown}"
  systemctl show "$unit" --property=ActiveState --property=SubState --property=Result --no-pager 2>/dev/null || true
  return 1
}

systemctl daemon-reload
systemctl start hrb-platform.service
wait_for_service_active "hrb-platform.service" "HRB_PLATFORM"
systemctl restart hrb-frontend.service
wait_for_service_active "hrb-frontend.service" "HRB_FRONTEND"

BACKEND_READY_HTTP=000
for _ in $(seq 1 30); do
  BACKEND_READY_HTTP="$(curl -sS -o /dev/null -w '%{http_code}' --max-time 3 'http://127.0.0.1:3101/api/trpc/drivers.list' 2>/dev/null || true)"
  case "$BACKEND_READY_HTTP" in
    401|403|412) break ;;
  esac
  systemctl is-active --quiet hrb-platform || break
  sleep 2
done
case "$BACKEND_READY_HTTP" in
  401|403|412) echo "BACKEND_LOCAL_READINESS_HTTP=$BACKEND_READY_HTTP" ;;
  *) echo "FAIL=BACKEND_LOCAL_READINESS_HTTP:$BACKEND_READY_HTTP"; false ;;
esac
systemctl is-active --quiet hrb-platform.service
systemctl is-active --quiet hrb-frontend.service

S3_RUNTIME_STATE=PENDING_EXTERNAL_INPUT
S3_RUNTIME_ENV=NOT_CONFIGURED
S3_MINIO_HEALTH_HTTP=NOT_CONFIGURED
if [ "$S3_READY" -eq 1 ]; then
  S3_RUNTIME_ENV=MISSING
  platform_pid="$(systemctl show hrb-platform.service -p MainPID --value 2>/dev/null || true)"
  if [ -n "$platform_pid" ] && [ "$platform_pid" != 0 ] && [ -r "/proc/$platform_pid/environ" ]; then
    runtime_env="$(tr '\0' '\n' < "/proc/$platform_pid/environ")"
    runtime_ok=1
    for name in HRB_S3_ENDPOINT HRB_S3_BUCKET HRB_S3_REGION HRB_S3_ACCESS_KEY_ID HRB_S3_SECRET_ACCESS_KEY; do
      printf '%s\n' "$runtime_env" | grep -q "^${name}=" || runtime_ok=0
    done
    [ "$runtime_ok" -eq 1 ] && S3_RUNTIME_ENV=PASS
  fi

  S3_MINIO_HEALTH_HTTP=000
  for _ in $(seq 1 20); do
    S3_MINIO_HEALTH_HTTP="$(curl -sS -o /dev/null -w '%{http_code}' --connect-timeout 1 --max-time 3 'http://127.0.0.1:9000/minio/health/live' 2>/dev/null || true)"
    [ "$S3_MINIO_HEALTH_HTTP" = 200 ] && break
    sleep 1
  done
  if [ "$S3_RUNTIME_ENV" = PASS ] && [ "$S3_MINIO_HEALTH_HTTP" = 200 ]; then
    S3_RUNTIME_STATE=READY
  else
    echo "FAIL=S3_RUNTIME_NOT_READY:env=$S3_RUNTIME_ENV:health=$S3_MINIO_HEALTH_HTTP"
    false
  fi
fi
echo "S3_RUNTIME_ENV=$S3_RUNTIME_ENV"
echo "S3_MINIO_HEALTH_HTTP=$S3_MINIO_HEALTH_HTTP"

EXPECTED_JS="$(grep -oE '/assets/index-[A-Za-z0-9_-]+\.js' "$CURRENT/dist/public/index.html" | head -n1 || true)"
[ -n "$EXPECTED_JS" ] || { echo 'FAIL=EXPECTED_FRONTEND_BUNDLE_MISSING'; false; }
PUBLIC_PROBE_RESULT=""
wait_for_public_http_200() {
  local url="$1"
  local output="$2"
  local marker="$3"
  local expected_asset="${4:-}"
  local probe=""
  local code=000
  local actual_asset=""
  for _ in $(seq 1 20); do
    probe="$(curl -sS -o "$output" -w '%{http_code}:%{time_total}' --connect-timeout 2 --max-time 5 "$url" 2>/dev/null || true)"
    code="${probe%%:*}"
    [ -n "$code" ] || code=000
    if [ "$code" = 200 ]; then
      if [ -n "$expected_asset" ]; then
        actual_asset="$(grep -oE '/assets/index-[A-Za-z0-9_-]+\.js' "$output" | head -n1 || true)"
        if [ "$actual_asset" != "$expected_asset" ]; then
          sleep 2
          continue
        fi
      fi
      PUBLIC_PROBE_RESULT="$probe"
      echo "$marker=$code"
      [ -z "$expected_asset" ] || echo 'PUBLIC_BUNDLE_READY=YES'
      return 0
    fi
    sleep 2
  done
  echo "FAIL=${marker}:${code:-000}"
  return 1
}

wait_for_public_http_200 "https://hrb.it.com/" /tmp/hrb-public-root "PUBLIC_ROOT_READY_HTTP" "$EXPECTED_JS"
ROOT_PROBE="$PUBLIC_PROBE_RESULT"
PUBLIC_ROOT_CODE="${ROOT_PROBE%%:*}"
PUBLIC_ROOT_SECONDS="${ROOT_PROBE#*:}"
wait_for_public_http_200 "https://hrb.it.com/login" /tmp/hrb-login "PUBLIC_LOGIN_READY_HTTP"
LOGIN_PROBE="$PUBLIC_PROBE_RESULT"
LOGIN_CODE="${LOGIN_PROBE%%:*}"
LOGIN_SECONDS="${LOGIN_PROBE#*:}"
PUBLIC_JS="$(grep -oE '/assets/index-[A-Za-z0-9_-]+\.js' /tmp/hrb-public-root | head -n1 || true)"
[ "$PUBLIC_JS" = "$EXPECTED_JS" ] || { echo 'FAIL=FRONTEND_PUBLIC_BUNDLE_MISMATCH'; false; }
ROUTE_COUNT=0
for path in /dashboard /workspace /command /tasks /live /reports /admin/platform /admin/platform-monitor /settings/activity-log /logistics/tracking /sectors/logistics /sectors/hr /sectors/retail /sectors/projects /sectors/crm /sectors/monitoring /sectors/maintenance /sectors/integrations /retail/operations /activation /support /smart-capture /m/driver /m/client; do
  code="$(curl -sS -o /tmp/hrb-route-body -w '%{http_code}' --connect-timeout 2 --max-time 12 "https://hrb.it.com$path" 2>/dev/null || true)"
  [ "$code" = 200 ] || { echo "FAIL=ROUTE:$path:$code"; false; }
  ROUTE_COUNT="$((ROUTE_COUNT + 1))"
done
echo "ROUTE_SMOKE_COUNT=$ROUTE_COUNT"
ISOLATION_HTTP="$BACKEND_READY_HTTP"
case "$ISOLATION_HTTP" in 401|403|412) ;; *) echo "FAIL=ISOLATION_GATE_UNEXPECTED:$ISOLATION_HTTP"; false;; esac
SMART_EDGE_ROUTE_HTTP="$(curl -sS -o /dev/null -w '%{http_code}' --max-time 10 https://hrb.it.com/api/smart-edge/registrations || true)"
[ "$SMART_EDGE_ROUTE_HTTP" = 401 ] || { echo "FAIL=SMART_EDGE_ROUTE_HTTP:$SMART_EDGE_ROUTE_HTTP"; false; }
MS_HTTP=NOT_TESTED
if [ "$MICROSOFT_PROVIDER_STATE" = CONFIGURED ]; then
  MS_HTTP="$(curl -sS -o /dev/null -w '%{http_code}' --max-time 10 https://hrb.it.com/api/auth/oauth/microsoft || true)"
  [ "$MS_HTTP" = 302 ] || { echo "FAIL=MICROSOFT_START_HTTP:$MS_HTTP"; false; }
fi
LIVE_TARGET="$(readlink -f "$CURRENT")"
node scripts/verify-release-identity.mjs "$LIVE_TARGET" "$REMOTE_SHA" "$SERVER_BUNDLE_SHA256"
LIVE_SHA="$(git -C "$LIVE_TARGET" rev-parse HEAD)"
[ "$LIVE_SHA" = "$REMOTE_SHA" ] || { echo "FAIL=SHA_MISMATCH:$REMOTE_SHA:$LIVE_SHA"; false; }

# Independently observe the public service SHA, database readiness and served pages.
# Fail and trigger application rollback rather than trusting the local symlink alone.
node scripts/verify-public-release.mjs --expected-sha "$REMOTE_SHA"
echo "PUBLIC_EXTERNAL_RELEASE_GATE=PASS"

DEPLOY_FINISHED_MS="$(date +%s%3N)"
DEPLOY_DURATION_MS="$((DEPLOY_FINISHED_MS - DEPLOY_STARTED_MS))"
trap - ERR
printf 'DEPLOY_RESULT=PASS\nVERIFIED_SHA=%s\nJWT_SECRET=READY\nPOSTGRES=READY\nPRODUCTION_TABLES=%s\nSCHEMA_GATES=PASS\nLATEST_CANONICAL_MIGRATIONS=PASS\nLATEST_SCHEMA_THROUGH=0080\nOPERATIONS_ORCHESTRATOR_SCHEMA=PASS\nAI_BUSINESS_SERVICES_SCHEMA=PASS\nRETAIL_CLOSURE_SCHEMA=PASS\nINGESTION_SCHEMA=PASS\nSMART_EDGE_SCHEMA=PASS\nEXTERNAL_CUSTOMER_ACCESS_SCHEMA=PASS\nSMART_EDGE_ROUTE_HTTP=%s\nSMART_EDGE_BUNDLE_SHA256=%s\nHR_OPERATIONAL_SCHEMA=PASS\nAUDIT_APPEND_ONLY=PASS\nTRUST_LEDGER_SCHEMA=PASS\nTRUST_LEDGER_APPEND_ONLY=PASS\nDECISION_PULSE_SCHEMA=PASS\nOWNER_EXECUTION_TABLE=PASS\nN8N_OWNER_EXECUTION_CHANNEL=%s\nDISPOSABLE_DATABASE_TESTS=PASS\nBUILD_DURATION_MS=%s\nFULL_TEST_DURATION_MS=%s\nDEPLOY_DURATION_MS=%s\nSERVER_BUNDLE_BYTES=%s\nSERVER_BUNDLE_SHA256=%s\nPUBLIC_ROOT_SECONDS=%s\nPUBLIC_LOGIN_SECONDS=%s\nROUTE_SMOKE_COUNT=%s\nMICROSOFT_CREDENTIAL_PROBE=%s\nMICROSOFT_PROVIDER=%s\nMICROSOFT_START_HTTP=%s\nGOOGLE_MAPS_SERVER_PROBE=%s\nMAP_BROWSER_BUILD_BINDING=%s\nS3_CONFIGURATION=%s\nHRB_PLATFORM=ACTIVE\nHRB_FRONTEND=ACTIVE\nPUBLIC_HTTP=%s\nPUBLIC_LOGIN_HTTP=%s\nPUBLIC_BUNDLE_MATCH=YES\nMOBILE_ROUTES=PASS\nISOLATION_HTTP=%s\nROLLBACK_GUARD=APP_ONLY\nBACKUP=%s\nVERIFIED_AT=%s\n' "$REMOTE_SHA" "$PROD_TABLES" "$SMART_EDGE_ROUTE_HTTP" "$SMART_EDGE_BUNDLE_SHA256" "$OWNER_EXECUTION_CHANNEL" "$BUILD_DURATION_MS" "$TEST_DURATION_MS" "$DEPLOY_DURATION_MS" "$SERVER_BUNDLE_BYTES" "$SERVER_BUNDLE_SHA256" "$PUBLIC_ROOT_SECONDS" "$LOGIN_SECONDS" "$ROUTE_COUNT" "$MS_CREDENTIAL_STATE" "$MICROSOFT_PROVIDER_STATE" "$MS_HTTP" "$MAP_SERVER_STATE" "$([ "$MAP_BROWSER_READY" -eq 1 ] && printf PASS || printf PENDING_EXTERNAL_INPUT)" "$S3_RUNTIME_STATE" "$PUBLIC_ROOT_CODE" "$LOGIN_CODE" "$ISOLATION_HTTP" "$(basename "$CUTOVER_BACKUP")" "$(date -Is)"

