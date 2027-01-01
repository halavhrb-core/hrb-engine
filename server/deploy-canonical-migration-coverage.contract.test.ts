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
  .filter(file => /^\d{4}_.*\.sql$/.test(file) && Number(file.slice(0, 4)) > 36)
  .sort();

describe("canonical deployment migration coverage", () => {
  it("cannot leave a sequential migration after 0036 outside the canonical deploy array", () => {
    const array = deploy.match(/^MIGRATIONS=\(\n([\s\S]*?)^\)$/m)?.[1] ?? "";
    const orderedFiles = [...array.matchAll(/^\s*drizzle\/(\d{4}_\S+\.sql)\s*$/gm)]
      .map(match => match[1])
      .filter(file => Number(file.slice(0, 4)) > 36);
    expect(orderedFiles).toEqual(post36Migrations);
    expect(orderedFiles).toContain("0073_otp_timestamptz.sql");
    expect(orderedFiles).toContain("0074_verified_phone_login.sql");
    expect(orderedFiles).toContain("0075_madar_elias_google.sql");
    expect(orderedFiles).toContain("0076_customer_recognition.sql");
    expect(latestAssert).toContain("assert_eq MADAR_GOOGLE_LINK_COLUMNS 6 ");
    expect(latestAssert).toContain("assert_eq MADAR_GOOGLE_LINK_KEYS 2 ");
    expect(latestAssert).toContain("assert_eq MADAR_GOOGLE_LINK_CHECKS 4 ");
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
    const latest = post36Migrations.at(-1)!.slice(0, 4);
    const receipt = `LATEST_SCHEMA_THROUGH=${latest}`;
    expect(latestAssert.match(/LATEST_SCHEMA_THROUGH=\d{4}/g)).toEqual([receipt]);
    expect(deploy.match(/LATEST_SCHEMA_THROUGH=\d{4}/g)).toEqual([receipt, receipt]);
    expect(latestAssert).toContain("SUBSCRIPTION_VAULT_TABLES");
    expect(latestAssert).toContain("AI_BUSINESS_SERVICES_SCHEMA=PASS");
    expect(deploy).toContain("RETAIL_CLOSURE_SCHEMA=PASS");
  });

  it("checks OTP time zones, phone identity and challenge integrity before reporting success", () => {
    const gates = latestAssert.split("printf 'LATEST_CANONICAL_MIGRATIONS=PASS")[0];
    for (const [marker, count, detail] of [
      ["OTP_TIMESTAMPTZ_COLUMNS", 3, "data_type='timestamp with time zone'"],
      ["PHONE_LOGIN_TABLES", 2, "'verified_phone_logins','phone_login_challenges'"],
      ["PHONE_LOGIN_BINDING_COLUMNS", 4, "('verified_at','timestamptz')"],
      ["PHONE_LOGIN_CHALLENGE_COLUMNS", 9, "('request_id','uuid')"],
      ["PHONE_LOGIN_HASH_WIDTHS", 3, "character_maximum_length=64"],
      ["PHONE_LOGIN_KEYS", 3, "UNIQUE (phone_hash)"],
      ["PHONE_LOGIN_FOREIGN_KEYS", 4, "FOREIGN KEY (tenant_id)"],
      ["PHONE_LOGIN_CHECKS", 6, "phone_login_challenges_attempts_check"],
      ["PHONE_LOGIN_RATE_INDEXES", 4, "phone_login_recent_ip"],
      ["PHONE_LOGIN_ACTIVE_UNIQUE", 2, "indisunique and indisvalid"],
    ] as const) {
      const gate = gates.split("\n").find(line => line.startsWith(`assert_eq ${marker} ${count} `));
      expect(gate, marker).toContain(detail);
    }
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

