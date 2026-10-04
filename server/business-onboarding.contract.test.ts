import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { findDestructiveStatements, findSeedDataStatements } from "./testing/destructiveSql";

const onboarding = readFileSync(new URL("./routers/businessOnboarding.ts", import.meta.url), "utf8");
const systemRouter = readFileSync(new URL("./_core/systemRouter.ts", import.meta.url), "utf8");
const migration = readFileSync(new URL("../drizzle/0039_zero_friction_onboarding.sql", import.meta.url), "utf8");
const universal = readFileSync(new URL("./ingestion/contracts/universal-enterprise.contract.ts", import.meta.url), "utf8");
const ingestion = readFileSync(new URL("./routers/ingestionCore.ts", import.meta.url), "utf8");
const tenantsPage = readFileSync(new URL("../client/src/pages/admin/Tenants.tsx", import.meta.url), "utf8");

describe("zero-friction onboarding and source mirror contract", () => {
  it("uses the same tenant trial and preserves the legal admission gate", () => {
    expect(systemRouter).toContain("return 30;");
    expect(systemRouter).toContain("separateTrialDatabase: false");
    expect(systemRouter).toContain("realDataAllowedOnlyAfterAdmissionGate: true");
    expect(onboarding).toContain("tenant_subscriptions");
    expect(onboarding).toContain("FULL_PLATFORM_TRIAL");
    expect(onboarding).toContain("evaluateLegalDataAdmission");
    expect(onboarding).toContain("realDataAllowed: false");
    expect(onboarding).not.toContain("CREATE DATABASE");
  });

  it("keeps business-owner authority tenant-scoped and gives verification only to the explicit platform owner", () => {
    expect(onboarding).toContain("BUSINESS_ADMIN_REQUIRED");
    expect(onboarding).toContain("PLATFORM_OWNER_ROLE_RESERVED");
    expect(onboarding).toContain("platformOwnerProcedure");
    expect(onboarding).toContain("platformReviewQueue");
    expect(onboarding).toContain("reviewBusinessIdentity");
    expect(onboarding).toContain("approveLegalDataAdmission");
    expect(onboarding).toContain("lockLegalDataAdmission");
    expect(onboarding).toContain("recordAuditEvent");
    expect(onboarding).toContain("seedRoleTemplates");
    expect(onboarding).toContain('["camera_monitor", "Camera Monitor", ["dashboard", "monitoring", "alerts"]]');
    expect(onboarding).toContain("createCustomRole");
    expect(onboarding).toContain("updateCustomRole");
    expect(onboarding).toContain("copyRoleTemplate");
    expect(onboarding).toContain("disableRoleTemplate");
    expect(migration).toContain("business_role_templates_no_platform_owner_ck");
    expect(migration).toContain("role_key <> 'platform_owner'");
  });

  it("keeps platform verification inside the existing tenant administration surface", () => {
    expect(tenantsPage).toContain("platformReviewQueue");
    expect(tenantsPage).toContain("reviewBusinessIdentity");
    expect(tenantsPage).toContain("approveLegalDataAdmission");
    expect(tenantsPage).toContain("lockLegalDataAdmission");
    expect(tenantsPage).toContain("الحساب النشط لا يعني أن البيانات التشغيلية أصبحت مسموحة");
    expect(tenantsPage).toContain("لا يتم اعتماد سجل تجاري أو سياسة أو بوابة بيانات تلقائيًا");
  });

  it("stores only hashes and references for business identity, prefill and passports", () => {
    expect(onboarding).toContain("submitBusinessIdentity");
    expect(onboarding).toContain("commercial_registration_hash");
    expect(onboarding).toContain("hash(input.commercialRegistration)");
    expect(onboarding).toContain("verification_status = 'PENDING'");
    expect(onboarding).toContain("BUSINESS_IDENTITY_SUBMITTED");
    expect(onboarding).toContain("realDataAllowed: false");
    expect(onboarding).toContain("identifier_hash");
    expect(onboarding).toContain("hash(input.identifier)");
    expect(onboarding).toContain("token_hash");
    expect(onboarding).toContain("hash(token)");
    expect(onboarding).toContain("PREFILL_PENDING_CONFIRMATION");
    expect(onboarding).toContain("externalLookupPerformed: false");
    expect(migration).not.toContain("credential_secret");
  });

  it("makes source mirrors read-only and prohibits write-back by default", () => {
    expect(migration).toContain("access_mode varchar(16) NOT NULL DEFAULT 'READ_ONLY'");
    expect(migration).toContain("write_back_enabled boolean NOT NULL DEFAULT false");
    expect(migration).toContain("access_mode = 'READ_ONLY' AND write_back_enabled = false");
    expect(onboarding).toContain('accessMode: "READ_ONLY"');
    expect(onboarding).toContain("writeBackEnabled: false");
    expect(onboarding).toContain("listSourceMirrors");
    expect(onboarding).toContain("registerSourceMirror");
  });

  it("registers every requested universal entity only in the canonical staging pipeline", () => {
    for (const entity of [
      "BUSINESS", "BRANCH", "LICENSE", "USER", "EMPLOYEE", "EMPLOYEE_CREDENTIAL", "CUSTOMER", "SUPPLIER",
      "ACCOUNT", "JOURNAL", "INVOICE", "PAYMENT", "WAREHOUSE", "INVENTORY_ITEM", "STOCK_MOVEMENT",
      "POS_DEVICE", "CASHIER_SHIFT", "CAMERA", "CAMERA_EVENT", "GPS_DEVICE", "VEHICLE", "DOCUMENT", "COMPLIANCE_CREDENTIAL",
    ]) expect(universal).toContain(`'${entity}'`);
    expect(universal).toContain("table: 'staging_only'");
    expect(ingestion).toContain('"UNIVERSAL_ENTERPRISE"');
    expect(ingestion).toContain("CANONICAL_WRITE_NOT_CONFIGURED");
  });

  it("adds append-audited, non-destructive PostgreSQL structures without seeds", () => {
    expect(migration).toContain("business_onboarding_audit_log");
    expect(migration).toContain("compliance_credentials");
    expect(onboarding).toContain("registerComplianceCredential");
    expect(onboarding).toContain("listComplianceAlerts");
    expect(onboarding).toContain("EXPIRES_90_DAYS");
    expect(onboarding).toContain("EXPIRES_30_DAYS");
    expect(findDestructiveStatements(migration)).toEqual([]);
    expect(findSeedDataStatements(migration)).toEqual([]);
  });
});
