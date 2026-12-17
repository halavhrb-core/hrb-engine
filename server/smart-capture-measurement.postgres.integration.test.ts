import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";

import type { User } from "../drizzle/schema";
import type { TrpcContext } from "./_core/context";
import {
  attachTenantMembership,
  type AuthenticatedTenantUser,
} from "./_core/tenantMembership";
import { getDb } from "./db";
import { appRouter } from "./routers";

const describeDb = process.env.DATABASE_URL ? describe : describe.skip;
type Database = NonNullable<Awaited<ReturnType<typeof getDb>>>;

function context(user: AuthenticatedTenantUser): TrpcContext {
  return {
    user,
    req: { protocol: "https", headers: {} } as TrpcContext["req"],
    res: { clearCookie: () => undefined } as unknown as TrpcContext["res"],
  };
}

function storedUser(id: number, openId: string): User {
  const now = new Date();
  return {
    id,
    openId,
    name: openId,
    email: `${openId}@example.invalid`,
    loginMethod: "integration-test",
    role: "admin",
    createdAt: now,
    updatedAt: now,
    lastSignedIn: now,
    tenantId: "default",
    status: "active",
    oauthProvider: null,
    oauthProviderId: null,
  };
}

describeDb("SMART_CAPTURE_MEASUREMENT — live PostgreSQL", () => {
  const suffix = `${Date.now()}-${Math.floor(Math.random() * 100000)}`;
  const tenantA = `scm-measure-a-${suffix}`.slice(0, 63);
  const tenantB = `scm-measure-b-${suffix}`.slice(0, 63);
  const openIdA = `scm-measure-admin-a-${suffix}`;
  const openIdB = `scm-measure-admin-b-${suffix}`;
  const sessionA = randomUUID();
  const zoneA = randomUUID();
  let db: Database | null = null;
  let adminA: AuthenticatedTenantUser | null = null;
  let adminB: AuthenticatedTenantUser | null = null;

  const database = (): Database => {
    if (!db) throw new Error("PostgreSQL fixture is not initialized");
    return db;
  };
  const actorA = (): AuthenticatedTenantUser => {
    if (!adminA) throw new Error("Tenant A actor is not initialized");
    return adminA;
  };
  const actorB = (): AuthenticatedTenantUser => {
    if (!adminB) throw new Error("Tenant B actor is not initialized");
    return adminB;
  };

  beforeAll(async () => {
    db = await getDb();
    if (!db) throw new Error("DATABASE_URL is set but PostgreSQL is unavailable");

    await database().execute(sql`
      INSERT INTO tenants (id, name, plan, is_active)
      VALUES
        (${tenantA}, 'Measurement Synthetic A', 'starter', true),
        (${tenantB}, 'Measurement Synthetic B', 'starter', true)
    `);
    const users = await database().execute(sql`
      INSERT INTO users (openid, name, email, loginmethod, role, status)
      VALUES
        (${openIdA}, 'Measurement Admin A', ${`${openIdA}@example.invalid`}, 'integration-test', 'admin', 'active'),
        (${openIdB}, 'Measurement Admin B', ${`${openIdB}@example.invalid`}, 'integration-test', 'admin', 'active')
      RETURNING id, openid
    `);
    const ids = new Map(
      (users.rows as Array<{ id: number; openid: string }>).map(row => [row.openid, Number(row.id)]),
    );

    await database().execute(sql`
      INSERT INTO tenant_memberships (user_open_id, tenant_id, tenant_role, status)
      VALUES
        (${openIdA}, ${tenantA}, 'owner', 'active'),
        (${openIdB}, ${tenantB}, 'owner', 'active')
    `);
    for (const tenantId of [tenantA, tenantB]) {
      // Keep each parameterized statement independent. PostgreSQL's extended
      // query protocol rejects multiple commands in one prepared statement.
      await database().execute(sql`
        INSERT INTO tenant_registrations (
          tenant_id, legal_name, verification_status, verified_at, verified_by
        ) VALUES (
          ${tenantId}, 'Synthetic Measurement Tenant', 'VERIFIED', NOW(), 'ci'
        )
      `);
      await database().execute(sql`
        INSERT INTO tenant_subscriptions (
          tenant_id, plan_code, status, activated_at
        ) VALUES (
          ${tenantId}, 'CI_SYNTHETIC', 'ACTIVE', NOW()
        )
      `);
      await database().execute(sql`
        INSERT INTO legal_data_admissions (
          tenant_id, status, isolation_revision, privacy_notice_version,
          dpa_version, retention_policy_version, incident_response_version,
          data_residency_reviewed, approved_by, approved_at
        ) VALUES (
          ${tenantId}, 'APPROVED', 'ci-measurement-isolation-v1',
          'ci-privacy-v1', 'ci-dpa-v1', 'ci-retention-v1',
          'ci-incident-v1', true, 'ci', NOW()
        )
      `);
    }

    adminA = await attachTenantMembership(storedUser(ids.get(openIdA)!, openIdA));
    adminB = await attachTenantMembership(storedUser(ids.get(openIdB)!, openIdB));

    await database().execute(sql`
      INSERT INTO smart_capture_sessions (
        session_id, tenant_id, title, target_type, status, capture_plan,
        required_count, completed_count, completion_percent, created_by_user_id
      ) VALUES (
        ${sessionA}::uuid, ${tenantA}, 'Synthetic measurement session',
        'site', 'IN_PROGRESS', '[]'::jsonb, 0, 0, 0, ${ids.get(openIdA)!}
      )
    `);
    await database().execute(sql`
      INSERT INTO smart_capture_zones (
        zone_id, tenant_id, session_id, floor_no, zone_type, name_ar,
        indoor, criticality, requires_dimensions
      ) VALUES (
        ${zoneA}::uuid, ${tenantA}, ${sessionA}::uuid, 0,
        'room', 'Synthetic measured zone', true, 'NORMAL', true
      )
    `);
  });

  afterAll(async () => {
    if (!db) return;
    await database().execute(sql`DELETE FROM smart_capture_camera_findings WHERE tenant_id IN (${tenantA}, ${tenantB})`);
    await database().execute(sql`DELETE FROM smart_capture_spatial_tasks WHERE tenant_id IN (${tenantA}, ${tenantB})`);
    await database().execute(sql`DELETE FROM smart_capture_zones WHERE tenant_id IN (${tenantA}, ${tenantB})`);
    await database().execute(sql`DELETE FROM smart_capture_sessions WHERE tenant_id IN (${tenantA}, ${tenantB})`);
    await database().execute(sql`DELETE FROM legal_data_admissions WHERE tenant_id IN (${tenantA}, ${tenantB})`);
    await database().execute(sql`DELETE FROM tenant_subscriptions WHERE tenant_id IN (${tenantA}, ${tenantB})`);
    await database().execute(sql`DELETE FROM tenant_registrations WHERE tenant_id IN (${tenantA}, ${tenantB})`);
    await database().execute(sql`DELETE FROM tenant_memberships WHERE user_open_id IN (${openIdA}, ${openIdB})`);
    await database().execute(sql`DELETE FROM users WHERE openid IN (${openIdA}, ${openIdB})`);
    await database().execute(sql`DELETE FROM tenants WHERE id IN (${tenantA}, ${tenantB})`);
  });

  it("saves calibrated AR dimensions and reopens the exact persisted evidence", async () => {
    const caller = appRouter.createCaller(context(actorA()));
    const saved = await caller.smartCaptureSpatial.saveMeasurements({
      sessionId: sessionA,
      zoneId: zoneA,
      lengthM: 10,
      widthM: 5,
      heightM: 3,
      source: "AR",
      referenceLengthM: 2,
      observedReferenceLengthM: 2.04,
    });
    expect(saved.areaM2).toBe(50);
    expect(saved.measurementAccuracy).toMatchObject({
      referenceLengthM: 2,
      observedLengthM: 2.04,
      relativeErrorPercent: 2,
      tolerancePercent: 5,
      withinTolerance: true,
    });

    const reopened = await appRouter
      .createCaller(context(actorA()))
      .smartCaptureSpatial.get({ sessionId: sessionA });
    expect(reopened.zones[0]).toMatchObject({
      zoneId: zoneA,
      lengthM: 10,
      widthM: 5,
      heightM: 3,
      areaM2: 50,
      measurementSource: "AR",
      measurementConfirmed: true,
      measurementCalibration: {
        source: "AR",
        unit: "m",
        referenceLengthM: 2,
        observedLengthM: 2.04,
        relativeErrorPercent: 2,
        tolerancePercent: 5,
        withinTolerance: true,
          dimensions: {
            lengthM: 10,
            widthM: 5,
            heightM: 3,
            areaM2: 50,
          },
      },
    });
  });

  it("rejects calibration error above five percent without overwriting the accepted value", async () => {
    const caller = appRouter.createCaller(context(actorA()));
    await expect(
      caller.smartCaptureSpatial.saveMeasurements({
        sessionId: sessionA,
        zoneId: zoneA,
        lengthM: 99,
        widthM: 99,
        heightM: 3,
        source: "LIDAR",
        referenceLengthM: 2,
        observedReferenceLengthM: 2.12,
      }),
    ).rejects.toMatchObject({
      code: "PRECONDITION_FAILED",
      message: "SMART_CAPTURE_CALIBRATION_ERROR_TOO_HIGH",
    });
    const reopened = await caller.smartCaptureSpatial.get({ sessionId: sessionA });
    expect(reopened.zones[0]).toMatchObject({ lengthM: 10, widthM: 5, areaM2: 50 });
  });

  it("rejects an AR or LiDAR result without a paired known reference", async () => {
    const caller = appRouter.createCaller(context(actorA()));
    await expect(
      caller.smartCaptureSpatial.saveMeasurements({
        sessionId: sessionA,
        zoneId: zoneA,
        lengthM: 10,
        widthM: 5,
        heightM: 3,
        source: "LIDAR",
      }),
    ).rejects.toMatchObject({
      code: "PRECONDITION_FAILED",
      message: "SMART_CAPTURE_SENSOR_CALIBRATION_REQUIRED",
    });
  });

  it("hides the session and zone from another admitted tenant", async () => {
    const callerB = appRouter.createCaller(context(actorB()));
    await expect(
      callerB.smartCaptureSpatial.get({ sessionId: sessionA }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(
      callerB.smartCaptureSpatial.saveMeasurements({
        sessionId: sessionA,
        zoneId: zoneA,
        lengthM: 1,
        widthM: 1,
        heightM: 1,
        source: "TAPE",
      }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("locks dimensions once analysis starts or a final report exists", async () => {
    const caller = appRouter.createCaller(context(actorA()));
    const assertRejectedWithoutOverwrite = async () => {
      await expect(
        caller.smartCaptureSpatial.saveMeasurements({
          sessionId: sessionA,
          zoneId: zoneA,
          lengthM: 88,
          widthM: 77,
          heightM: 3,
          source: "TAPE",
        }),
      ).rejects.toMatchObject({
        code: "PRECONDITION_FAILED",
        message: "SMART_CAPTURE_MEASUREMENTS_LOCKED_FOR_ANALYSIS",
      });
      const reopened = await caller.smartCaptureSpatial.get({ sessionId: sessionA });
      expect(reopened.zones[0]).toMatchObject({ lengthM: 10, widthM: 5, areaM2: 50 });
    };

    await database().execute(sql`
      UPDATE smart_capture_sessions
      SET status = 'ANALYZING', final_report = NULL
      WHERE tenant_id = ${tenantA} AND session_id = ${sessionA}::uuid
    `);
    await assertRejectedWithoutOverwrite();

    await database().execute(sql`
      UPDATE smart_capture_sessions
      SET status = 'COMPLETED', final_report = NULL
      WHERE tenant_id = ${tenantA} AND session_id = ${sessionA}::uuid
    `);
    await assertRejectedWithoutOverwrite();

    await database().execute(sql`
      UPDATE smart_capture_sessions
      SET status = 'READY_FOR_ANALYSIS', final_report = '{"synthetic":true}'::jsonb
      WHERE tenant_id = ${tenantA} AND session_id = ${sessionA}::uuid
    `);
    await assertRejectedWithoutOverwrite();
  });
});


