import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import type { User } from "../drizzle/schema";
import type { TrpcContext } from "./_core/context";
import { getDb } from "./db";
import { appRouter } from "./routers";

const describeDb = process.env.DATABASE_URL ? describe : describe.skip;
type Database = NonNullable<Awaited<ReturnType<typeof getDb>>>;

function context(user: User): TrpcContext {
  return {
    user,
    req: { protocol: "https", headers: {} } as TrpcContext["req"],
    res: { clearCookie: () => undefined } as unknown as TrpcContext["res"],
  };
}

function user(id: number, tenantId: string, openId: string): User {
  const now = new Date();
  return {
    id, tenantId, openId, name: openId, email: `${openId}@example.invalid`,
    loginMethod: "integration-test", role: "admin", status: "active",
    createdAt: now, updatedAt: now, lastSignedIn: now,
    oauthProvider: null, oauthProviderId: null,
  };
}

describeDb("SYNTHETIC_OWNER_RENTER_E2E — live PostgreSQL", () => {
  const suffix = `${Date.now()}-${Math.floor(Math.random() * 100000)}`;
  const tenantA = `orer-a-${suffix}`.slice(0, 63);
  const tenantB = `orer-b-${suffix}`.slice(0, 63);
  let db: Database | null = null;
  let actorA: User | null = null;
  let actorB: User | null = null;
  const previousPlatformOwnerIds = process.env.PLATFORM_OWNER_USER_IDS;

  const database = (): Database => {
    if (!db) throw new Error("PostgreSQL fixture is not initialized");
    return db;
  };
  const firstActor = (): User => {
    if (!actorA) throw new Error("Tenant A actor is not initialized");
    return actorA;
  };
  const secondActor = (): User => {
    if (!actorB) throw new Error("Tenant B actor is not initialized");
    return actorB;
  };

  beforeAll(async () => {
    const resolved = await getDb();
    if (!resolved) throw new Error("DATABASE_URL is set but PostgreSQL is unavailable");
    db = resolved;

    await database().execute(sql`
      INSERT INTO tenants (id, name, plan, is_active)
      VALUES (${tenantA}, 'Owner Renter Synthetic A', 'starter', true),
             (${tenantB}, 'Owner Renter Synthetic B', 'starter', true)
    `);
    const a = await database().execute(sql`
      INSERT INTO users (openid, name, email, loginmethod, role, tenant_id, status)
      VALUES (${`orer-a-${suffix}`}, 'Synthetic A', ${`orer-a-${suffix}@example.invalid`},
              'integration-test', 'admin', ${tenantA}, 'active')
      RETURNING id
    `);
    const b = await database().execute(sql`
      INSERT INTO users (openid, name, email, loginmethod, role, tenant_id, status)
      VALUES (${`orer-b-${suffix}`}, 'Synthetic B', ${`orer-b-${suffix}@example.invalid`},
              'integration-test', 'admin', ${tenantB}, 'active')
      RETURNING id
    `);
    actorA = user(Number((a.rows[0] as { id: number }).id), tenantA, `orer-a-${suffix}`);
    actorB = user(Number((b.rows[0] as { id: number }).id), tenantB, `orer-b-${suffix}`);
    process.env.PLATFORM_OWNER_USER_IDS = String(firstActor().id);

    for (const tenantId of [tenantA, tenantB]) {
      await database().execute(sql`
        INSERT INTO tenant_registrations (tenant_id, legal_name, verification_status, verified_at, verified_by)
        VALUES (${tenantId}, 'Synthetic Admission', 'VERIFIED', now(), 'integration-test')
      `);
      await database().execute(sql`
        INSERT INTO tenant_subscriptions (tenant_id, status, activated_at)
        VALUES (${tenantId}, 'ACTIVE', now())
      `);
      await database().execute(sql`
        INSERT INTO legal_data_admissions (
          tenant_id, status, isolation_revision, privacy_notice_version,
          dpa_version, retention_policy_version, incident_response_version,
          data_residency_reviewed, approved_by, approved_at
        ) VALUES (
          ${tenantId}, 'APPROVED', 'synthetic-isolation-v1', 'synthetic-privacy-v1',
          'synthetic-dpa-v1', 'synthetic-retention-v1', 'synthetic-incident-v1',
          true, 'integration-test', now()
        )
      `);
    }
  });

  afterAll(async () => {
    if (!db) return;
    for (const tenantId of [tenantA, tenantB]) {
      await database().execute(sql`DELETE FROM real_estate_leases WHERE tenant_id=${tenantId}`);
      await database().execute(sql`DELETE FROM property_ownerships WHERE tenant_id=${tenantId}`);
      await database().execute(sql`DELETE FROM real_estate_units WHERE tenant_id=${tenantId}`);
      await database().execute(sql`DELETE FROM real_estate_properties WHERE tenant_id=${tenantId}`);
      await database().execute(sql`DELETE FROM real_estate_parties WHERE tenant_id=${tenantId}`);
      await database().execute(sql`DELETE FROM legal_data_admissions WHERE tenant_id=${tenantId}`);
      await database().execute(sql`DELETE FROM tenant_subscriptions WHERE tenant_id=${tenantId}`);
      await database().execute(sql`DELETE FROM tenant_registrations WHERE tenant_id=${tenantId}`);
    }
    await database().execute(sql`DELETE FROM users WHERE id IN (${actorA?.id ?? -1}, ${actorB?.id ?? -1})`);
    await database().execute(sql`DELETE FROM tenants WHERE id IN (${tenantA}, ${tenantB})`);
    if (previousPlatformOwnerIds === undefined) delete process.env.PLATFORM_OWNER_USER_IDS;
    else process.env.PLATFORM_OWNER_USER_IDS = previousPlatformOwnerIds;
  });

  it("owner → property → unit → renter → certified lease → read-back → isolation → reconciliation → rollback", async () => {
    const a = appRouter.createCaller(context(firstActor()));
    const b = appRouter.createCaller(context(secondActor()));

    const owner = await a.ownerRenter.createParty({
      role: "OWNER", type: "INDIVIDUAL", displayName: "مالك اصطناعي",
      identityReference: `synthetic-owner-${suffix}-12-34`,
      mobile: "0500000-001",
    }) as { id: number; identity_last4: string; mobile_last4: string };
    const renter = await a.ownerRenter.createParty({
      role: "RENTER", type: "INDIVIDUAL", displayName: "مستأجر اصطناعي",
      identityReference: `synthetic-renter-${suffix}-56-78`,
      mobile: "0500000-002",
    }) as { id: number; identity_last4: string; mobile_last4: string };

    expect(owner).toMatchObject({ identity_last4: "1234", mobile_last4: "0001" });
    expect(renter).toMatchObject({ identity_last4: "5678", mobile_last4: "0002" });

    await a.ownerRenter.verifyParty({
      tenantId: tenantA, partyId: Number(owner.id), source: "EJAR",
      evidenceReference: `synthetic-owner-ejar-evidence-${suffix}`,
    });
    await a.ownerRenter.verifyParty({
      tenantId: tenantA, partyId: Number(renter.id), source: "EJAR",
      evidenceReference: `synthetic-renter-ejar-evidence-${suffix}`,
    });

    const property = await a.ownerRenter.createProperty({
      propertyRef: `PROP-${suffix}`, name: "عقار اصطناعي", city: "الرياض",
      usageType: "RESIDENTIAL",
    }) as { id: number };
    const unit = await a.ownerRenter.createUnit({
      propertyId: Number(property.id), unitRef: "UNIT-1", unitType: "APARTMENT",
    }) as { id: number };
    await a.ownerRenter.recordOwnership({
      ownerPartyId: Number(owner.id), propertyId: Number(property.id),
      validFrom: "2026-01-01", evidenceReference: `synthetic-title-${suffix}`,
    });
    const lease = await a.ownerRenter.createLease({
      propertyId: Number(property.id), unitId: Number(unit.id),
      ownerPartyId: Number(owner.id), renterPartyId: Number(renter.id),
      contractReference: `synthetic-ejar-draft-${suffix}-1234`,
      contractSource: "EJAR",
      startDate: "2026-01-01", endDate: "2026-12-31",
      annualRent: 12000,
    }) as { id: number };
    const activated = await a.ownerRenter.certifyAndActivateLease({
      tenantId: tenantA,
      leaseId: Number(lease.id),
      ejarContractReference: `synthetic-certified-ejar-${suffix}-5678`,
      evidenceReference: `synthetic-ejar-certification-evidence-${suffix}`,
    }) as { id: number };

    const snapshot = await a.ownerRenter.snapshot();
    expect(snapshot).toHaveLength(1);
    expect(snapshot[0]).toMatchObject({
      id: activated.id, property_ref: `PROP-${suffix}`, unit_ref: "UNIT-1",
      contract_source: "EJAR", certification_status: "CERTIFIED", lease_status: "ACTIVE",
    });

    await expect(b.ownerRenter.createUnit({
      propertyId: Number(property.id), unitRef: "CROSS-TENANT", unitType: "APARTMENT",
    })).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect(await b.ownerRenter.snapshot()).toEqual([]);

    const reconciled = await a.ownerRenter.reconcile();
    expect(reconciled).toMatchObject({
      orphan_units: 0, invalid_owners: 0, invalid_renters: 0,
      overlapping_active_leases: 0, pass: true,
    });

    await database().execute(sql`DELETE FROM real_estate_leases WHERE tenant_id=${tenantA}`);
    await database().execute(sql`DELETE FROM property_ownerships WHERE tenant_id=${tenantA}`);
    await database().execute(sql`DELETE FROM real_estate_units WHERE tenant_id=${tenantA}`);
    await database().execute(sql`DELETE FROM real_estate_properties WHERE tenant_id=${tenantA}`);
    await database().execute(sql`DELETE FROM real_estate_parties WHERE tenant_id=${tenantA}`);

    const rollback = await database().execute(sql`
      SELECT
        (SELECT count(*)::int FROM real_estate_parties WHERE tenant_id=${tenantA}) AS parties,
        (SELECT count(*)::int FROM real_estate_properties WHERE tenant_id=${tenantA}) AS properties,
        (SELECT count(*)::int FROM real_estate_units WHERE tenant_id=${tenantA}) AS units,
        (SELECT count(*)::int FROM property_ownerships WHERE tenant_id=${tenantA}) AS ownerships,
        (SELECT count(*)::int FROM real_estate_leases WHERE tenant_id=${tenantA}) AS leases
    `);
    expect(rollback.rows[0]).toEqual({
      parties: 0, properties: 0, units: 0, ownerships: 0, leases: 0,
    });
  });
});
