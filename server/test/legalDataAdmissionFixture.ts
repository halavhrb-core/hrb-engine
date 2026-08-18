import { sql } from "drizzle-orm";

type TestDb = NonNullable<Awaited<ReturnType<typeof import("../db").getDb>>>;

/**
 * Grants real-data admission to synthetic test tenants only by creating the same
 * records production requires. This is deliberately not an env flag or bypass:
 * tests must satisfy registration, entitlement, privacy, retention, incident,
 * isolation, and residency gates exactly as a real admitted tenant would.
 */
export async function approveSyntheticTenantForRealData(
  db: TestDb,
  tenantId: string,
): Promise<void> {
  await db.execute(sql`
    INSERT INTO tenant_registrations
      (tenant_id, legal_name, commercial_registration_hash, verification_status,
       verified_at, verified_by, evidence, updated_at)
    VALUES
      (${tenantId}, ${`Synthetic ${tenantId}`}, ${`test-hash-${tenantId}`},
       'VERIFIED', NOW(), 'vitest-fixture',
       ${JSON.stringify({ synthetic: true, purpose: "tenant-isolation-test" })}::jsonb,
       NOW())
    ON CONFLICT (tenant_id) DO UPDATE SET
      verification_status = 'VERIFIED',
      verified_at = NOW(),
      verified_by = 'vitest-fixture',
      evidence = EXCLUDED.evidence,
      updated_at = NOW()
  `);

  await db.execute(sql`
    INSERT INTO tenant_subscriptions
      (tenant_id, plan_code, status, activated_at, auto_renew, updated_at)
    VALUES
      (${tenantId}, 'TEST_FULL_PLATFORM', 'ACTIVE', NOW(), false, NOW())
    ON CONFLICT (tenant_id) DO UPDATE SET
      plan_code = 'TEST_FULL_PLATFORM',
      status = 'ACTIVE',
      activated_at = NOW(),
      auto_renew = false,
      updated_at = NOW()
  `);

  await db.execute(sql`
    INSERT INTO legal_data_admissions
      (tenant_id, status, isolation_revision, privacy_notice_version, dpa_version,
       retention_policy_version, incident_response_version, data_residency_reviewed,
       cross_border_processing, voice_enabled, location_enabled, ai_external_enabled,
       approved_by, approved_at, evidence, updated_at)
    VALUES
      (${tenantId}, 'APPROVED', 'vitest-isolation-v1', 'vitest-privacy-v1',
       'vitest-dpa-v1', 'vitest-retention-v1', 'vitest-incident-v1', true,
       false, false, false, false, 'vitest-fixture', NOW(),
       ${JSON.stringify({ synthetic: true, external_processing: false })}::jsonb,
       NOW())
    ON CONFLICT (tenant_id) DO UPDATE SET
      status = 'APPROVED',
      isolation_revision = 'vitest-isolation-v1',
      privacy_notice_version = 'vitest-privacy-v1',
      dpa_version = 'vitest-dpa-v1',
      retention_policy_version = 'vitest-retention-v1',
      incident_response_version = 'vitest-incident-v1',
      data_residency_reviewed = true,
      cross_border_processing = false,
      voice_enabled = false,
      location_enabled = false,
      ai_external_enabled = false,
      approved_by = 'vitest-fixture',
      approved_at = NOW(),
      evidence = EXCLUDED.evidence,
      updated_at = NOW()
  `);
}

export async function removeSyntheticTenantRealDataAdmission(
  db: TestDb,
  tenantId: string,
): Promise<void> {
  await db.execute(sql`DELETE FROM consent_events WHERE tenant_id = ${tenantId}`);
  await db.execute(sql`DELETE FROM legal_data_admissions WHERE tenant_id = ${tenantId}`);
  await db.execute(sql`DELETE FROM tenant_subscriptions WHERE tenant_id = ${tenantId}`);
  await db.execute(sql`DELETE FROM tenant_registrations WHERE tenant_id = ${tenantId}`);
}
