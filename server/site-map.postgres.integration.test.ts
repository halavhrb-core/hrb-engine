import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";

const databaseUrl = process.env.DATABASE_URL ?? "";
const suite = databaseUrl.startsWith("postgres") ? describe : describe.skip;
const tenantA = `site-map-a-${randomUUID()}`;
const tenantB = `site-map-b-${randomUUID()}`;

let db: NonNullable<Awaited<ReturnType<typeof import("../db").getDb>>>;
let callerA: ReturnType<
  typeof import("./routers/siteOperations").siteOperationsRouter.createCaller
>;
let callerB: typeof callerA;
const userIds = new Map<string, number>();

const context = (tenantId: string) =>
  ({
    user: {
      id: userIds.get(tenantId)!,
      tenantId,
      role: "admin",
      tenantRole: "owner",
      status: "active",
      openId: `site-map-${tenantId}`,
    },
  }) as never;

suite("tenant-scoped local site map PostgreSQL projection", () => {
  beforeAll(async () => {
    const database = new URL(databaseUrl).pathname.replace(/^\//, "");
    if (database !== "hrb_test") {
      throw new Error("The exact hrb_test disposable database is required");
    }
    const { getDb } = await import("../db");
    db = (await getDb())!;

    for (const tenantId of [tenantA, tenantB]) {
      await db.execute(sql`
        INSERT INTO tenants(id,name,plan,is_active,settings)
        VALUES(${tenantId},${tenantId},'full_platform',true,
          '{"enterprise":{"enabledModules":["locations","monitoring"]}}'::jsonb)
      `);
      await db.execute(sql`
        INSERT INTO tenant_registrations(
          tenant_id,legal_name,verification_status,verified_at,verified_by,evidence
        ) VALUES(${tenantId},${tenantId},'VERIFIED',now(),'site-map-test','{}'::jsonb)
      `);
      await db.execute(sql`
        INSERT INTO tenant_subscriptions(tenant_id,plan_code,status,activated_at,auto_renew)
        VALUES(${tenantId},'FULL_PLATFORM','ACTIVE',now(),false)
      `);
      await db.execute(sql`
        INSERT INTO legal_data_admissions(
          tenant_id,status,isolation_revision,privacy_notice_version,dpa_version,
          retention_policy_version,incident_response_version,data_residency_reviewed,
          cross_border_processing,approved_by,approved_at,evidence
        ) VALUES(
          ${tenantId},'APPROVED','SITE_MAP_TEST','TEST','TEST','TEST','TEST',
          true,false,'site-map-test',now(),'{}'::jsonb
        )
      `);
      const user = await db.execute(sql`
        INSERT INTO users(openid,name,loginmethod,role,tenant_id,status)
        VALUES(${`site-map-${tenantId}`},'Site Map Test Admin','test','admin',${tenantId},'active')
        RETURNING id
      `);
      userIds.set(tenantId, Number(user.rows[0].id));
    }

    const { siteOperationsRouter } = await import("./routers/siteOperations");
    callerA = siteOperationsRouter.createCaller(context(tenantA));
    callerB = siteOperationsRouter.createCaller(context(tenantB));
  });

  afterAll(async () => {
    if (!db) return;
    for (const tenantId of [tenantA, tenantB]) {
      await db.execute(sql`DELETE FROM smart_capture_camera_findings WHERE tenant_id=${tenantId}`);
      await db.execute(sql`DELETE FROM smart_capture_spatial_tasks WHERE tenant_id=${tenantId}`);
      await db.execute(sql`DELETE FROM smart_capture_zones WHERE tenant_id=${tenantId}`);
      await db.execute(sql`DELETE FROM smart_capture_items WHERE tenant_id=${tenantId}`);
      await db.execute(sql`DELETE FROM smart_capture_sessions WHERE tenant_id=${tenantId}`);
      await db.execute(sql`DELETE FROM tenant_devices WHERE tenant_id=${tenantId}`);
      await db.execute(sql`DELETE FROM branches WHERE tenant_id=${tenantId}`);
      await db.execute(sql`DELETE FROM business_onboarding_audit_log WHERE tenant_id=${tenantId}`);
      await db.execute(sql`DELETE FROM legal_data_admissions WHERE tenant_id=${tenantId}`);
      await db.execute(sql`DELETE FROM tenant_subscriptions WHERE tenant_id=${tenantId}`);
      await db.execute(sql`DELETE FROM tenant_registrations WHERE tenant_id=${tenantId}`);
      await db.execute(sql`DELETE FROM users WHERE tenant_id=${tenantId}`);
      await db.execute(sql`DELETE FROM tenants WHERE id=${tenantId}`);
    }
  });

  it("selects only the latest admitted session and reopens the same bounded projection", async () => {
    const site = await callerA.saveSite({
      code: "SITE-MAP",
      name: "Synthetic site map",
      profile: { type: "factory", floors: 2 },
    });
    const { smartCaptureRouter } = await import("./routers/smartCapture");
    const captureA = smartCaptureRouter.createCaller(context(tenantA));
    const older = await captureA.start({
      siteId: site.id,
      title: "Older capture",
      targetType: "factory",
    });
    await db.execute(sql`
      UPDATE smart_capture_sessions
      SET updated_at=now() - interval '1 day'
      WHERE tenant_id=${tenantA} AND session_id=${older.sessionId}::uuid
    `);
    const olderZone = randomUUID();
    await db.execute(sql`
      INSERT INTO smart_capture_zones(
        zone_id,tenant_id,session_id,floor_no,zone_type,name_ar,
        area_m2,measurement_source,measurement_confirmed,coverage_percent,audit_status
      ) VALUES(
        ${olderZone}::uuid,${tenantA},${older.sessionId}::uuid,0,'PRODUCTION',
        'منطقة قديمة',99,'TAPE',true,100,'PASS'
      )
    `);

    const latest = await captureA.start({
      siteId: site.id,
      title: "Latest capture",
      targetType: "factory",
    });
    const measuredZone = randomUUID();
    const unmeasuredZone = randomUUID();
    await db.execute(sql`
      INSERT INTO smart_capture_zones(
        zone_id,tenant_id,session_id,floor_no,zone_type,name_ar,
        length_m,width_m,height_m,area_m2,
        measurement_source,measurement_confirmed,coverage_percent,audit_status
      ) VALUES(
        ${measuredZone}::uuid,${tenantA},${latest.sessionId}::uuid,0,'PRODUCTION',
        'الإنتاج',10,5,3,50,'LASER',true,100,'PASS'
      )
    `);
    await db.execute(sql`
      INSERT INTO smart_capture_zones(
        zone_id,tenant_id,session_id,floor_no,zone_type,name_ar,
        measurement_confirmed,coverage_percent,audit_status
      ) VALUES(
        ${unmeasuredZone}::uuid,${tenantA},${latest.sessionId}::uuid,1,'WAREHOUSE',
        'المخزن',false,0,'NOT_RUN'
      )
    `);
    await db.execute(sql`
      INSERT INTO smart_capture_spatial_tasks(
        task_id,tenant_id,session_id,zone_id,task_key,category,label_ar,
        instruction_ar,required,status,quality_status
      ) VALUES(
        ${randomUUID()}::uuid,${tenantA},${latest.sessionId}::uuid,
        ${measuredZone}::uuid,'site-map-access','ACCESS','مدخل الإنتاج',
        'اختبار اصطناعي',true,'CAPTURED','ACCEPTED'
      )
    `);
    await db.execute(sql`
      INSERT INTO smart_capture_camera_findings(
        finding_id,tenant_id,session_id,zone_id,finding_type,label_ar,
        risk_level,confidence,detail
      ) VALUES(
        ${randomUUID()}::uuid,${tenantA},${latest.sessionId}::uuid,
        ${unmeasuredZone}::uuid,'BLIND_SPOT','زاوية غير مرئية','HIGH',0.9,
        '{"synthetic":true}'::jsonb
      )
    `);
    await callerA.registerDevice({
      siteId: site.id,
      zoneId: measuredZone,
      name: "Synthetic camera",
      deviceType: "IP_CAMERA",
      capabilities: ["LIVE_VIDEO"],
      connectionMethod: "ONVIF",
    });
    await callerA.registerDevice({
      siteId: site.id,
      zoneId: olderZone,
      name: "Synthetic old-session camera",
      deviceType: "IP_CAMERA",
      capabilities: ["LIVE_VIDEO"],
      connectionMethod: "ONVIF",
    });
    await callerA.registerDevice({
      siteId: site.id,
      name: "Synthetic unplaced sensor",
      deviceType: "SENSOR",
      capabilities: ["TEMPERATURE"],
      connectionMethod: "EDGE",
    });

    const first = await callerA.siteMap();
    const map = first[0];
    expect(first).toHaveLength(1);
    expect(map.session?.sessionId).toBe(latest.sessionId);
    expect(map.floors.flatMap(floor => floor.zones).map(zone => zone.zoneId))
      .toEqual([measuredZone, unmeasuredZone]);
    expect(map.floors.flatMap(floor => floor.zones).some(zone => zone.zoneId === olderZone))
      .toBe(false);
    expect(map.summary).toMatchObject({
      zoneCount: 2,
      measuredZones: 1,
      estimatedZones: 0,
      notMeasuredZones: 1,
      verifiedVisibleZones: 1,
      notVisibleZones: 1,
      accessPointCount: 1,
      blindSpotCount: 1,
      deviceCount: 3,
      mappedDeviceCount: 1,
      unmappedDeviceCount: 2,
    });
    expect(map.floors[0].zones[0].accessPoints[0].evidenceState).toBe("VERIFIED");
    expect(map.floors[0].zones[0].devices).toHaveLength(1);
    expect(map.floors[0].zones[0].devices[0]).toMatchObject({
      name: "Synthetic camera",
      connectionMethod: "ONVIF",
      status: "UNKNOWN",
    });
    expect(map.unmappedDevices.map(device => device.name).sort()).toEqual([
      "Synthetic old-session camera",
      "Synthetic unplaced sensor",
    ]);

    const { siteOperationsRouter } = await import("./routers/siteOperations");
    const reopened = await siteOperationsRouter.createCaller(context(tenantA)).siteMap();
    expect(reopened).toEqual(first);

    await db.execute(sql`
      UPDATE smart_capture_zones
      SET area_m2=55
      WHERE tenant_id=${tenantA} AND zone_id=${measuredZone}::uuid
    `);
    const inconsistent = await callerA.siteMap();
    expect(inconsistent[0].floors[0].zones[0]).toMatchObject({
      zoneId: measuredZone,
      areaM2: null,
      measurementState: "NOT_MEASURED",
    });
    expect(inconsistent[0].summary).toMatchObject({
      measuredZones: 0,
      notMeasuredZones: 2,
    });
    await db.execute(sql`
      UPDATE smart_capture_zones
      SET area_m2=50
      WHERE tenant_id=${tenantA} AND zone_id=${measuredZone}::uuid
    `);

    const otherSite = await callerB.saveSite({
      code: "SITE-MAP-B",
      name: "Synthetic site map B",
      profile: { type: "branch" },
    });
    const captureB = smartCaptureRouter.createCaller(context(tenantB));
    const sessionB = await captureB.start({
      siteId: otherSite.id,
      title: "Tenant B capture",
      targetType: "branch",
    });
    const zoneB = randomUUID();
    await db.execute(sql`
      INSERT INTO smart_capture_zones(
        zone_id,tenant_id,session_id,floor_no,zone_type,name_ar,
        measurement_confirmed,coverage_percent,audit_status
      ) VALUES(
        ${zoneB}::uuid,${tenantB},${sessionB.sessionId}::uuid,0,'OFFICE',
        'موقع المستأجر ب',false,0,'NOT_RUN'
      )
    `);
    const otherProjection = await callerB.siteMap();
    expect(otherProjection).toHaveLength(1);
    expect(otherProjection[0]).toMatchObject({
      id: otherSite.id,
      session: { sessionId: sessionB.sessionId },
      summary: { zoneCount: 1 },
    });
    expect(otherProjection.some(candidate => candidate.id === site.id)).toBe(false);
  });
});


