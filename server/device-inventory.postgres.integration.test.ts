import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";

const databaseUrl = process.env.DATABASE_URL ?? "";
const suite = databaseUrl.startsWith("postgres") ? describe : describe.skip;
const tenantA = `device-inventory-a-${randomUUID()}`;
const tenantB = `device-inventory-b-${randomUUID()}`;

let db: NonNullable<Awaited<ReturnType<typeof import("./db").getDb>>>;
let callerA: ReturnType<
  typeof import("./routers/siteOperations").siteOperationsRouter.createCaller
>;
let callerB: typeof callerA;
const userIds = new Map<string, number>();

const context = (tenantId: string, tenantRole = "owner") =>
  ({
    user: {
      id: userIds.get(tenantId)!,
      tenantId,
      role: "admin",
      tenantRole,
      status: "active",
      openId: `device-inventory-${tenantId}`,
    },
  }) as never;

suite("tenant/site/zone device inventory PostgreSQL acceptance", () => {
  beforeAll(async () => {
    const database = new URL(databaseUrl).pathname.replace(/^\//, "");
    if (database !== "hrb_test") {
      throw new Error("The exact hrb_test disposable database is required");
    }
    const { getDb } = await import("./db");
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
        ) VALUES(${tenantId},${tenantId},'VERIFIED',now(),'device-inventory-test','{}'::jsonb)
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
          ${tenantId},'APPROVED','DEVICE_INVENTORY_TEST','TEST','TEST','TEST','TEST',
          true,false,'device-inventory-test',now(),'{}'::jsonb
        )
      `);
      const user = await db.execute(sql`
        INSERT INTO users(openid,name,loginmethod,role,tenant_id,status)
        VALUES(
          ${`device-inventory-${tenantId}`},
          'Device Inventory Test Admin','test','admin',${tenantId},'active'
        )
        RETURNING id
      `);
      userIds.set(tenantId, Number(user.rows[0].id));
      await db.execute(sql`
        INSERT INTO tenant_memberships(user_open_id,tenant_id,tenant_role,status)
        VALUES(${`device-inventory-${tenantId}`},${tenantId},'owner','active')
      `);
    }

    const { siteOperationsRouter } = await import("./routers/siteOperations");
    callerA = siteOperationsRouter.createCaller(context(tenantA));
    callerB = siteOperationsRouter.createCaller(context(tenantB));
  });

  afterAll(async () => {
    if (!db) return;
    for (const tenantId of [tenantA, tenantB]) {
      await db.execute(sql`DELETE FROM tenant_devices WHERE tenant_id=${tenantId}`);
      await db.execute(sql`DELETE FROM smart_capture_zones WHERE tenant_id=${tenantId}`);
      await db.execute(sql`DELETE FROM smart_capture_items WHERE tenant_id=${tenantId}`);
      await db.execute(sql`DELETE FROM smart_capture_sessions WHERE tenant_id=${tenantId}`);
      await db.execute(sql`DELETE FROM branches WHERE tenant_id=${tenantId}`);
      await db.execute(sql`DELETE FROM business_onboarding_audit_log WHERE tenant_id=${tenantId}`);
      await db.execute(sql`DELETE FROM legal_data_admissions WHERE tenant_id=${tenantId}`);
      await db.execute(sql`DELETE FROM tenant_subscriptions WHERE tenant_id=${tenantId}`);
      await db.execute(sql`DELETE FROM tenant_registrations WHERE tenant_id=${tenantId}`);
      await db.execute(sql`DELETE FROM tenant_memberships WHERE tenant_id=${tenantId}`);
      await db.execute(sql`DELETE FROM users WHERE tenant_id=${tenantId}`);
      await db.execute(sql`DELETE FROM tenants WHERE id=${tenantId}`);
    }
  });

  it("persists positive A/B inventories, reopens exactly and keeps declarations unverified", async () => {
    const siteA = await callerA.saveSite({
      code: "DEVICE-A",
      name: "Synthetic device site A",
      profile: { type: "factory" },
    });
    const siteB = await callerB.saveSite({
      code: "DEVICE-B",
      name: "Synthetic device site B",
      profile: { type: "branch" },
    });
    const { smartCaptureRouter } = await import("./routers/smartCapture");
    const captureA = await smartCaptureRouter.createCaller(context(tenantA)).start({
      siteId: siteA.id,
      title: "Device inventory A",
      targetType: "factory",
    });
    const captureB = await smartCaptureRouter.createCaller(context(tenantB)).start({
      siteId: siteB.id,
      title: "Device inventory B",
      targetType: "branch",
    });
    const zoneA = randomUUID();
    const zoneB = randomUUID();
    await db.execute(sql`
      INSERT INTO smart_capture_zones(
        zone_id,tenant_id,session_id,floor_no,zone_type,name_ar
      ) VALUES(
        ${zoneA}::uuid,${tenantA},${captureA.sessionId}::uuid,0,'PRODUCTION','منطقة أ'
      )
    `);
    await db.execute(sql`
      INSERT INTO smart_capture_zones(
        zone_id,tenant_id,session_id,floor_no,zone_type,name_ar
      ) VALUES(
        ${zoneB}::uuid,${tenantB},${captureB.sessionId}::uuid,0,'OFFICE','منطقة ب'
      )
    `);

    const deviceA = await callerA.registerDevice({
      siteId: siteA.id,
      zoneId: zoneA,
      name: "Synthetic ONVIF camera A",
      deviceType: "IP_CAMERA",
      supplierName: "Synthetic supplier A",
      capabilities: ["MOTION", "LIVE_VIDEO", "MOTION"],
      connectionMethod: "ONVIF",
    });
    const deviceB = await callerB.registerDevice({
      siteId: siteB.id,
      zoneId: zoneB,
      name: "Synthetic RTSP camera B",
      deviceType: "IP_CAMERA",
      supplierName: "Synthetic supplier B",
      capabilities: ["RECORDING"],
      connectionMethod: "RTSP",
    });

    expect(deviceA.protocolStatus).toBe("UNVERIFIED");
    expect(deviceB.protocolStatus).toBe("UNVERIFIED");

    const inventoryA = await callerA.listDevices({ siteId: siteA.id });
    const inventoryB = await callerB.listDevices({ siteId: siteB.id });
    expect(inventoryA).toHaveLength(1);
    expect(inventoryB).toHaveLength(1);
    expect(inventoryA[0]).toMatchObject({
      id: deviceA.id,
      zoneId: zoneA,
      zoneName: "منطقة أ",
      zoneBindingStatus: "CURRENT",
      supplierName: "Synthetic supplier A",
      connectionMethod: "ONVIF",
      capabilitySource: "DECLARED",
      protocolStatus: "UNVERIFIED",
      protocolVerifiedAt: null,
    });
    expect(inventoryA[0].capabilities).toEqual(["LIVE_VIDEO", "MOTION"]);
    expect(inventoryB[0]).toMatchObject({
      id: deviceB.id,
      zoneId: zoneB,
      supplierName: "Synthetic supplier B",
      connectionMethod: "RTSP",
      capabilities: ["RECORDING"],
      protocolStatus: "UNVERIFIED",
    });
    expect(inventoryA.some(device => device.id === deviceB.id)).toBe(false);
    expect(inventoryB.some(device => device.id === deviceA.id)).toBe(false);

    const { siteOperationsRouter } = await import("./routers/siteOperations");
    const reopenedA = await siteOperationsRouter
      .createCaller(context(tenantA))
      .listDevices({ siteId: siteA.id });
    const reopenedB = await siteOperationsRouter
      .createCaller(context(tenantB))
      .listDevices({ siteId: siteB.id });
    expect(reopenedA).toEqual(inventoryA);
    expect(reopenedB).toEqual(inventoryB);
  });

  it("rejects cross-site and cross-tenant zones through both API and database boundaries", async () => {
    const siteA = (await callerA.listSites())[0];
    const siteB = (await callerB.listSites())[0];
    const otherSiteA = await callerA.saveSite({
      code: "DEVICE-A-OTHER",
      name: "Synthetic other site A",
      profile: { type: "warehouse" },
    });
    const zonesA = await db.execute(sql`
      SELECT zone_id FROM smart_capture_zones WHERE tenant_id=${tenantA} LIMIT 1
    `);
    const zonesB = await db.execute(sql`
      SELECT zone_id FROM smart_capture_zones WHERE tenant_id=${tenantB} LIMIT 1
    `);
    const zoneA = String(zonesA.rows[0].zone_id);
    const zoneB = String(zonesB.rows[0].zone_id);

    await expect(
      callerA.registerDevice({
        siteId: otherSiteA.id,
        zoneId: zoneA,
        name: "Wrong same-tenant site",
        deviceType: "IP_CAMERA",
        capabilities: [],
        connectionMethod: "ONVIF",
      }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(
      callerA.registerDevice({
        siteId: siteA.id,
        zoneId: zoneB,
        name: "Wrong tenant zone",
        deviceType: "IP_CAMERA",
        capabilities: [],
        connectionMethod: "RTSP",
      }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });

    await expect(
      db.execute(sql`
        INSERT INTO tenant_devices(
          id,tenant_id,branch_id,zone_id,name,device_type,created_by
        ) VALUES(
          ${randomUUID()},${tenantA},${otherSiteA.id},${zoneA}::uuid,
          'DB wrong site','IP_CAMERA',${userIds.get(tenantA)!}
        )
      `),
    ).rejects.toThrow();
    await expect(
      db.execute(sql`
        INSERT INTO tenant_devices(
          id,tenant_id,branch_id,zone_id,name,device_type,created_by
        ) VALUES(
          ${randomUUID()},${tenantA},${siteB.id},${zoneB}::uuid,
          'DB wrong tenant','IP_CAMERA',${userIds.get(tenantA)!}
        )
      `),
    ).rejects.toThrow();
  });

  it("rejects new registration in a historical same-site zone", async () => {
    const siteA = (await callerA.listSites())[0];
    const { smartCaptureRouter } = await import("./routers/smartCapture");
    const smartCapture = smartCaptureRouter.createCaller(context(tenantA));

    await db.execute(sql`
      UPDATE smart_capture_sessions
      SET updated_at=now()-interval '2 days', created_at=now()-interval '2 days'
      WHERE tenant_id=${tenantA} AND branch_id=${siteA.id}
    `);
    const historical = await smartCapture.start({
      siteId: siteA.id,
      title: "Historical device zone",
      targetType: "factory",
    });
    const historicalZone = randomUUID();
    await db.execute(sql`
      INSERT INTO smart_capture_zones(
        zone_id,tenant_id,session_id,floor_no,zone_type,name_ar
      ) VALUES(
        ${historicalZone}::uuid,${tenantA},${historical.sessionId}::uuid,0,
        'PRODUCTION','منطقة تاريخية'
      )
    `);
    const historicalDevice = await callerA.registerDevice({
      siteId: siteA.id,
      zoneId: historicalZone,
      name: "Previously current-zone camera",
      deviceType: "IP_CAMERA",
      capabilities: ["LIVE_VIDEO"],
      connectionMethod: "ONVIF",
    });

    await db.execute(sql`
      UPDATE smart_capture_sessions
      SET updated_at=now()-interval '1 day', created_at=now()-interval '1 day'
      WHERE tenant_id=${tenantA} AND session_id=${historical.sessionId}::uuid
    `);

    const current = await smartCapture.start({
      siteId: siteA.id,
      title: "Current device zone",
      targetType: "factory",
    });
    const currentZone = randomUUID();
    await db.execute(sql`
      INSERT INTO smart_capture_zones(
        zone_id,tenant_id,session_id,floor_no,zone_type,name_ar
      ) VALUES(
        ${currentZone}::uuid,${tenantA},${current.sessionId}::uuid,0,
        'PRODUCTION','منطقة حالية'
      )
    `);

    await expect(
      callerA.registerDevice({
        siteId: siteA.id,
        zoneId: historicalZone,
        name: "Historical-zone camera",
        deviceType: "IP_CAMERA",
        capabilities: ["LIVE_VIDEO"],
        connectionMethod: "ONVIF",
      }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });

    const currentDevice = await callerA.registerDevice({
      siteId: siteA.id,
      zoneId: currentZone,
      name: "Current-zone camera",
      deviceType: "IP_CAMERA",
      capabilities: ["LIVE_VIDEO"],
      connectionMethod: "ONVIF",
    });
    expect(currentDevice).toMatchObject({ protocolStatus: "UNVERIFIED" });

    const inventory = await callerA.listDevices({ siteId: siteA.id });
    expect(inventory.find(device => device.id === historicalDevice.id)).toMatchObject({
      zoneId: historicalZone,
      zoneName: null,
      zoneBindingStatus: "STALE",
    });
    expect(inventory.find(device => device.id === currentDevice.id)).toMatchObject({
      zoneId: currentZone,
      zoneName: "منطقة حالية",
      zoneBindingStatus: "CURRENT",
    });
  });

  it("requires current elevated tenant membership for site and device writes", async () => {
    const siteA = (await callerA.listSites())[0];
    const inventory = await callerA.listDevices({ siteId: siteA.id });
    const deviceId = inventory[0].id;
    const before = await db.execute(sql`
      SELECT count(*)::int AS count
      FROM tenant_devices
      WHERE tenant_id=${tenantA} AND archived_at IS NULL
    `);

    const ordinaryMember = (
      await import("./routers/siteOperations")
    ).siteOperationsRouter.createCaller(context(tenantA, "member"));
    await expect(
      ordinaryMember.registerDevice({
        siteId: siteA.id,
        name: "Rejected global-admin member device",
        deviceType: "SENSOR",
        capabilities: ["TEMPERATURE"],
        connectionMethod: "NETWORK",
      }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });

    await db.execute(sql`
      UPDATE tenant_memberships
      SET tenant_role='member'
      WHERE tenant_id=${tenantA}
        AND user_open_id=${`device-inventory-${tenantA}`}
    `);
    try {
      await expect(
        callerA.registerDevice({
          siteId: siteA.id,
          name: "Rejected stale-context device",
          deviceType: "SENSOR",
          capabilities: ["HUMIDITY"],
          connectionMethod: "NETWORK",
        }),
      ).rejects.toMatchObject({ code: "FORBIDDEN" });
      await expect(callerA.archiveDevice({ id: deviceId })).rejects.toMatchObject({
        code: "FORBIDDEN",
      });
      await expect(
        callerA.saveSite({
          id: siteA.id,
          code: "DEVICE-A",
          name: "Rejected stale-context site edit",
          profile: { type: "factory" },
        }),
      ).rejects.toMatchObject({ code: "FORBIDDEN" });
    } finally {
      await db.execute(sql`
        UPDATE tenant_memberships
        SET tenant_role='owner'
        WHERE tenant_id=${tenantA}
          AND user_open_id=${`device-inventory-${tenantA}`}
      `);
    }

    const after = await db.execute(sql`
      SELECT count(*)::int AS count
      FROM tenant_devices
      WHERE tenant_id=${tenantA} AND archived_at IS NULL
    `);
    expect(Number(after.rows[0].count)).toBe(Number(before.rows[0].count));
    await expect(callerA.listDevices({ siteId: siteA.id })).resolves.toEqual(inventory);
  });

  it("enforces verification constraints and stores no endpoint or credential columns", async () => {
    const siteA = (await callerA.listSites())[0];
    await expect(
      db.execute(sql`
        INSERT INTO tenant_devices(
          id,tenant_id,branch_id,name,device_type,protocol_status,
          capability_source,protocol_verified_at,created_by
        ) VALUES(
          ${randomUUID()},${tenantA},${siteA.id},'False verified','IP_CAMERA',
          'VERIFIED','PROBED',NULL,${userIds.get(tenantA)!}
        )
      `),
    ).rejects.toThrow();

    const staleProbeId = randomUUID();
    await db.execute(sql`
      INSERT INTO tenant_devices(
        id,tenant_id,branch_id,name,device_type,protocol_status,
        capability_source,protocol_verified_at,created_by
      ) VALUES(
        ${staleProbeId},${tenantA},${siteA.id},'Expired protocol probe','IP_CAMERA',
        'VERIFIED','PROBED',now()-interval '24 hours 1 second',${userIds.get(tenantA)!}
      )
    `);
    const staleProbe = (await callerA.listDevices({ siteId: siteA.id }))
      .find(device => device.id === staleProbeId);
    expect(staleProbe).toMatchObject({
      protocolStatus: "UNVERIFIED",
      protocolVerifiedAt: null,
      capabilitiesVerified: false,
    });

    await expect(
      db.execute(sql`
        INSERT INTO tenant_devices(
          id,tenant_id,branch_id,name,device_type,capabilities,created_by
        ) VALUES(
          ${randomUUID()},${tenantA},${siteA.id},'Bad capabilities','SENSOR',
          '{"not":"an array"}'::jsonb,${userIds.get(tenantA)!}
        )
      `),
    ).rejects.toThrow();

    const schema = await db.execute(sql`
      SELECT column_name
      FROM information_schema.columns
      WHERE table_schema='public' AND table_name='tenant_devices'
    `);
    const columns = schema.rows.map(row => String(row.column_name));
    const forbiddenEndpointOrCredentialColumn =
      /(^|_)(host(name)?|ip(_address)?|port|stream(_url)?|user(name)?|pass(word)?|credentials?|secrets?)(_|$)/;
    expect(
      columns.filter(column =>
        forbiddenEndpointOrCredentialColumn.test(column.toLowerCase()),
      ),
    ).toEqual([]);
  });
});

