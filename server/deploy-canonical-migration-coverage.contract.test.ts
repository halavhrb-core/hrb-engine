import { readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const root = resolve(import.meta.dirname, "..");
const deploy = readFileSync(
  resolve(root, "scripts/deploy-canonical-safe.sh"),
  "utf8"
);
const latestAssert = readFileSync(
  resolve(root, "scripts/assert-latest-canonical-schema.sh"),
  "utf8"
);
const migration48 = readFileSync(
  resolve(root, "drizzle/0048_retail_connector_provider_catalog.sql"),
  "utf8"
);
const migration52 = readFileSync(
  resolve(root, "drizzle/0052_retail_closure_partner_api.sql"),
  "utf8"
);
const migration61 = readFileSync(
  resolve(root, "drizzle/0061_smart_capture.sql"),
  "utf8"
);
const migration62 = readFileSync(
  resolve(root, "drizzle/0062_operations_orchestrator_persistence.sql"),
  "utf8"
);
const migration63 = readFileSync(
  resolve(root, "drizzle/0063_smart_capture_spatial_engine.sql"),
  "utf8"
);

const post36Migrations = readdirSync(resolve(root, "drizzle"))
  .filter(file => /^00(?:3[7-9]|[4-9]\d)_.*\.sql$/.test(file))
  .sort();

describe("canonical deployment migration coverage", () => {
  it("cannot leave a sequential migration after 0036 outside the canonical deploy array", () => {
    expect(post36Migrations.length).toBeGreaterThanOrEqual(17);
    expect(post36Migrations).toContain("0072_operational_assets.sql");
    expect(post36Migrations).toContain("0072_device_zone_inventory.sql");
    expect(post36Migrations).toContain("0080_sensor_event_active_scope.sql");
    expect(post36Migrations).toContain("0081_hr_case_files.sql");
    for (const file of post36Migrations) {
      expect(
        deploy,
        `${file} is not covered by deploy-canonical-safe.sh`
      ).toContain(`drizzle/${file}`);
    }
    expect(deploy).toContain("drizzle/0060_ai_business_service_actions.sql");
    expect(deploy).toContain("drizzle/0061_smart_capture.sql");
    expect(deploy).toContain(
      "drizzle/0062_operations_orchestrator_persistence.sql"
    );
    expect(deploy).toContain("drizzle/0063_smart_capture_spatial_engine.sql");
    expect(deploy).toContain(
      "drizzle/0053_retail_closure_evidence_immutability.sql"
    );
    expect(deploy).toContain("drizzle/0028_owner_renter_domain.sql");
  });

  it("verifies latest schema on both disposable and production databases", () => {
    expect(deploy).toContain(
      'bash scripts/assert-latest-canonical-schema.sh "$DB_USER" "$TEST_DB"'
    );
    expect(deploy).toContain(
      'bash scripts/assert-latest-canonical-schema.sh "$DB_USER" "$DB_NAME"'
    );
    expect(deploy).toContain("LATEST_CANONICAL_MIGRATIONS=PASS");
    expect(latestAssert).toContain("LATEST_SCHEMA_THROUGH=0081");
    expect(latestAssert).toContain("HR_CASES_SCHEMA=PASS");
    expect(deploy).toContain("HR_CASES_SCHEMA=PASS");
    expect(latestAssert).toContain("AI_BUSINESS_SERVICES_SCHEMA=PASS");
    expect(deploy).toContain("RETAIL_CLOSURE_SCHEMA=PASS");
  });

  it("asserts the post-0036 domains by named tables, columns, constraints and triggers", () => {
    for (const marker of [
      "TENANT_INVENTORY_FKS",
      "ONBOARDING_TABLES",
      "FLEXIBLE_ONBOARDING_TABLES",
      "OWNER_SMART_READ_TABLES",
      "OPERATIONAL_EVENT_TABLES",
      "RETAIL_OPERATION_TABLES",
      "RETAIL_CONNECTOR_CONSTRAINTS",
      "AI_USAGE_ATTRIBUTION_COLUMNS",
      "AI_PROVIDER_PRICING_COLUMNS",
      "RETAIL_CLOSURE_TABLES",
      "RETAIL_PARTNER_TABLES",
      "RETAIL_OBSERVED_EVIDENCE_CONSTRAINT",
      "RETAIL_CLOSURE_IMMUTABILITY_TRIGGERS",
      "OWNER_RENTER_TABLES",
      "DYNAMIC_CAPABILITY_TABLES",
      "LOYALTY_TABLES",
      "LOYALTY_LEDGER_APPEND_ONLY",
      "SUPPORT_BRIDGE_TABLES",
      "SUPPORT_SESSION_CAPABILITIES",
      "EMERGENCY_POS_RETRO_TABLES",
      "EMERGENCY_POS_RETRO_CONSTRAINTS",
      "EMERGENCY_POS_SOURCE_KIND_CONSTRAINT",
      "AI_BUSINESS_SERVICE_ACTION_TABLE",
      "AI_BUSINESS_SERVICE_ACTION_COLUMNS",
      "AI_BUSINESS_SERVICE_ACTION_UNIQUE",
      "OPERATIONS_ORCHESTRATOR_TABLES",
      "OPERATIONS_IDEMPOTENCY_TENANT_KEY",
      "OPERATIONS_TRANSACTION_TENANT_KEY",
      "OPERATIONS_TENANT_FOREIGN_KEYS",
      "OPERATIONS_STATE_CHECK",
      "OPERATIONS_AUDIT_APPEND_ONLY",
      "OPERATIONS_OUTBOX_PENDING_INDEX",
      "SMART_CAPTURE_TABLES",
      "SMART_CAPTURE_SESSION_COLUMNS",
      "SMART_CAPTURE_ZONE_AUDIT_COLUMNS",
      "SMART_CAPTURE_TASK_QUALITY_COLUMNS",
      "SMART_CAPTURE_AUDIT_CONSTRAINTS",
      "OPERATIONAL_ALERT_TABLE",
      "OPERATIONAL_ALERT_TENANT_KEY",
      "OPERATIONAL_ALERT_SITE_FK",
      "RETAIL_RECEIPT_IDEMPOTENCY_COLUMN",
      "RETAIL_RECEIPT_IDEMPOTENCY_INDEX",
      "OPERATIONAL_ASSET_MOVEMENT_APPEND_ONLY",
      "DEVICE_ZONE_SCOPE_TRIGGER",
      "SMART_CAPTURE_INVITE_TABLE",
      "SMART_CAPTURE_MULTIPART_ACTIVE_TASK_UQ",
      "SITE_RECORDING_ARCHIVE_TABLE",
      "SENSOR_EVENT_DEVICE_SCOPE_TRIGGER",
      "COMMERCE_ORDER_INBOX_SCOPE_TRIGGER",
      "WHATSAPP_EVENT_IDENTITY_FOREIGN_KEY",
      "SITE_RECORDING_DELETE_LEASE_CONSTRAINT",
      "SENSOR_EVENT_ACTIVE_TENANT_SCOPE",
      "SENSOR_EVENT_ACTIVE_SITE_SCOPE",
      "HR_CASE_TABLE",
      "HR_CASE_COLUMNS",
      "HR_CASE_REQUEST_KEY",
      "HR_CASE_EMPLOYEE_SCOPE",
      "HR_CASE_TENANT_FK",
      "HR_CASE_EVIDENCE_CHECKS",
      "HR_CASE_DISTINCT_RECORDS",
      "HR_CASE_PAGE_INDEX",
    ])
      expect(latestAssert).toContain(marker);
  });

  it("tenant-qualifies every operations child foreign key", () => {
    expect(migration62).toContain(
      "operations_transactions_tenant_transaction_uq"
    );
    expect(
      migration62.match(/FOREIGN KEY \(tenant_id, transaction_id\)/g)?.length
    ).toBe(3);
    expect(
      migration62.match(
        /REFERENCES operations_transactions\(tenant_id, transaction_id\)/g
      )?.length
    ).toBe(3);
  });

  it("keeps the two altered late migrations safe for repeated canonical application", () => {
    expect(migration48).toContain(
      "retail_connector_contract_provider_label_ck"
    );
    expect(migration48).toContain("IF NOT EXISTS");
    expect(migration52).toContain("retail_closure_observations_api_key_fk");
    expect(migration52).toContain(
      "retail_closure_connector_receipts_api_key_fk"
    );
    expect(
      migration52.match(/IF NOT EXISTS/g)?.length ?? 0
    ).toBeGreaterThanOrEqual(2);
  });

  it("keeps smart spatial capture migration additive and repeatable", () => {
    expect(migration61).toContain("smart_capture_sessions");
    expect(migration63).toContain("ADD COLUMN IF NOT EXISTS");
    expect(migration63).toContain("smart_capture_zones_audit_status_ck");
    expect(migration63).toContain(
      "smart_capture_spatial_tasks_quality_status_ck"
    );
  });

  it("waits for both systemd services to become active before runtime probes", () => {
    expect(deploy).toContain(
      'wait_for_service_active "hrb-platform.service" "HRB_PLATFORM"'
    );
    expect(deploy).toContain(
      'wait_for_service_active "hrb-frontend.service" "HRB_FRONTEND"'
    );
    expect(deploy).toContain("FAIL=${marker}_SERVICE_STATE:${state:-unknown}");
    expect(deploy).toContain("LATEST_SCHEMA_THROUGH=0081");
    expect(deploy).not.toContain("LATEST_SCHEMA_THROUGH=0059");
  });

  it("waits for public HTTP and the exact frontend bundle before accepting cutover", () => {
    expect(deploy).toContain('wait_for_public_http_200 "https://hrb.it.com/"');
    expect(deploy).toContain('"PUBLIC_ROOT_READY_HTTP" "$EXPECTED_JS"');
    expect(deploy).toContain(
      'wait_for_public_http_200 "https://hrb.it.com/login"'
    );
    expect(deploy).toContain("PUBLIC_BUNDLE_READY=YES");
    expect(deploy).toContain('"https://hrb.it.com$path" 2>/dev/null || true');
  });

  it("enforces a genuinely disposable, test-named PostgreSQL database for sensor evidence suites", () => {
    // Evidence-worker integration tests intentionally refuse production-shaped DB names.
    expect(deploy).toContain('TEST_DB="hrb_test_verify_');
    expect(deploy).toContain('"hrb_test_verify_$(date -u +%Y%m%d%H%M%S)_$$"');
    expect(deploy).toContain('docker exec hrb-postgres createdb -U "$DB_USER" "$TEST_DB"');
    expect(deploy).toContain("u.pathname = '/' + process.env.TEST_DB;");
    expect(deploy).toContain("DISPOSABLE_DATABASE_TESTS=PASS");
  });

  it("keeps supermarket customer entry and operations in production route smoke", () => {
    expect(deploy).toContain("/retail/operations");
    expect(deploy).toContain("/activation");
    expect(deploy).toContain("/support");
    expect(deploy).toContain("/smart-capture");
  });
});

