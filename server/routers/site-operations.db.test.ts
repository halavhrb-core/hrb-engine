import { beforeAll, afterAll, describe, it, expect } from "vitest";
import { sql } from "drizzle-orm";
import { randomUUID } from "node:crypto";
const url = process.env.DATABASE_URL ?? "";
const suite = url.startsWith("postgres") ? describe : describe.skip;
const A = "site-ops-test-a",
  B = "site-ops-test-b";
let db: NonNullable<Awaited<ReturnType<typeof import("../db").getDb>>>;
let a: ReturnType<
  typeof import("./siteOperations").siteOperationsRouter.createCaller
>;
let b: typeof a;
const userIds = new Map<string, number>();
const ctx = (tenantId: string) =>
  ({
    user: {
      id: userIds.get(tenantId)!,
      tenantId,
      role: "admin",
      tenantRole: "owner",
      status: "active",
      openId: "site-ops-test",
    },
  }) as never;
suite("site operations persistence and tenant isolation", () => {
  beforeAll(async () => {
    if (!/test|verify|acceptance/.test(new URL(url).pathname))
      throw new Error("Disposable database required");
    const { getDb } = await import("../db");
    db = (await getDb())!;
    for (const t of [A, B]) {
      await db.execute(
        sql`INSERT INTO tenants(id,name,plan,is_active,settings) VALUES(${t},${t},'full_platform',true,'{"enterprise":{"enabledModules":["monitoring","manufacturing"]}}'::jsonb)`
      );
      await db.execute(
        sql`INSERT INTO tenant_registrations(tenant_id,legal_name,verification_status,verified_at,verified_by,evidence) VALUES(${t},${t},'VERIFIED',now(),'test','{}'::jsonb)`
      );
      await db.execute(
        sql`INSERT INTO tenant_subscriptions(tenant_id,plan_code,status,activated_at,auto_renew) VALUES(${t},'FULL_PLATFORM','ACTIVE',now(),false)`
      );
      await db.execute(
        sql`INSERT INTO legal_data_admissions(tenant_id,status,isolation_revision,privacy_notice_version,dpa_version,retention_policy_version,incident_response_version,data_residency_reviewed,cross_border_processing,approved_by,approved_at,evidence) VALUES(${t},'APPROVED','TEST','TEST','TEST','TEST','TEST',true,false,'test',now(),'{}'::jsonb)`
      );
    }
    for (const t of [A, B]) {
      const user = await db.execute(
        sql`INSERT INTO users(openid,name,loginmethod,role,tenant_id,status) VALUES(${"site-ops-" + t},'Test Admin','test','admin',${t},'active') RETURNING id`
      );
      userIds.set(t, Number(user.rows[0].id));
    }
    const { siteOperationsRouter } = await import("./siteOperations");
    a = siteOperationsRouter.createCaller(ctx(A));
    b = siteOperationsRouter.createCaller(ctx(B));
  });
  afterAll(async () => {
    if (!db) return;
    for (const t of [A, B]) {
      await db.execute(
        sql`DELETE FROM smart_capture_items WHERE tenant_id=${t}`
      );
      await db.execute(
        sql`DELETE FROM smart_capture_sessions WHERE tenant_id=${t}`
      );
      await db.execute(sql`DELETE FROM tenant_devices WHERE tenant_id=${t}`);
      await db.execute(
        sql`DELETE FROM inventory_movements WHERE tenant_id=${t}`
      );
      await db.execute(sql`DELETE FROM inventory_items WHERE tenant_id=${t}`);
      await db.execute(sql`DELETE FROM warehouses WHERE tenant_id=${t}`);
      await db.execute(sql`DELETE FROM employees WHERE tenant_id=${t}`);
      await db.execute(sql`DELETE FROM branches WHERE tenant_id=${t}`);
      await db.execute(
        sql`DELETE FROM business_onboarding_audit_log WHERE tenant_id=${t}`
      );
      await db.execute(
        sql`DELETE FROM legal_data_admissions WHERE tenant_id=${t}`
      );
      await db.execute(
        sql`DELETE FROM tenant_subscriptions WHERE tenant_id=${t}`
      );
      await db.execute(
        sql`DELETE FROM tenant_registrations WHERE tenant_id=${t}`
      );
      await db.execute(sql`DELETE FROM users WHERE tenant_id=${t}`);
      await db.execute(sql`DELETE FROM tenants WHERE id=${t}`);
    }
  });
  it("saves and updates a site, rejects duplicate codes and cross-tenant updates", async () => {
    const site = await a.saveSite({
      code: "FACTORY",
      name: "Test Factory",
      profile: { type: "factory", floors: 2 },
    });
    expect((await a.listSites()).some(s => s.id === site.id)).toBe(true);
    expect(await b.listSites()).toEqual([]);
    await expect(
      b.saveSite({
        id: site.id,
        code: "STOLEN",
        name: "Other",
        profile: { type: "office" },
      })
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(
      a.saveSite({
        code: "FACTORY",
        name: "Duplicate",
        profile: { type: "factory" },
      })
    ).rejects.toMatchObject({ code: "CONFLICT" });
    await a.saveSite({
      id: site.id,
      code: "FACTORY",
      name: "Updated Factory",
      profile: { type: "factory", floors: 3 },
    });
    expect((await a.listSites())[0].profile.floors).toBe(3);
  });
  it("registers real metadata with UNKNOWN connection, cannot read/archive/register against another tenant", async () => {
    const site = (await a.listSites())[0];
    const device = await a.registerDevice({
      siteId: site.id,
      name: "DVR",
      deviceType: "DVR",
      model: "DS-7208HQHI-K1",
      connectionMethod: "UNCONFIGURED",
    });
    expect(device.status).toBe("UNKNOWN");
    expect((await a.listDevices({}))[0].lastSeenAt).toBeNull();
    expect(await b.listDevices({ siteId: site.id })).toEqual([]);
    await expect(
      b.registerDevice({
        siteId: site.id,
        name: "Cross",
        deviceType: "DVR",
        connectionMethod: "UNCONFIGURED",
      })
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(b.archiveDevice({ id: device.id })).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
    await a.archiveDevice({ id: device.id });
    expect(await a.listDevices({})).toEqual([]);
  });
  it("database FK independently blocks cross-tenant device and capture relationships", async () => {
    const site = (await a.listSites())[0];
    await expect(
      db.execute(
        sql`INSERT INTO tenant_devices(id,tenant_id,branch_id,name,device_type,created_by) VALUES(${randomUUID()},${B},${site.id},'Bad','DVR',9671)`
      )
    ).rejects.toThrow();
    const { smartCaptureRouter } = await import("./smartCapture");
    await expect(
      smartCaptureRouter
        .createCaller(ctx(B))
        .start({ siteId: site.id, title: "Wrong site", targetType: "factory" })
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
    const captured = await smartCaptureRouter
      .createCaller(ctx(A))
      .start({ siteId: site.id, title: "Test capture", targetType: "factory" });
    const row = await db.execute(
      sql`SELECT branch_id FROM smart_capture_sessions WHERE tenant_id=${A} AND session_id=${captured.sessionId}`
    );
    expect(row.rows[0].branch_id).toBe(site.id);
  });
  it("binds a device to a same-tenant site zone and keeps declared protocols unverified", async () => {
    const site = (await a.listSites())[0];
    const session = await db.execute(
      sql`SELECT session_id FROM smart_capture_sessions WHERE tenant_id=${A} AND branch_id=${site.id} ORDER BY created_at DESC LIMIT 1`
    );
    const zoneId = randomUUID();
    await db.execute(sql`INSERT INTO smart_capture_zones(
      zone_id,tenant_id,session_id,floor_no,zone_type,name_ar
    ) VALUES(${zoneId},${A},${session.rows[0].session_id},0,'PRODUCTION','منطقة اختبار')`);

    const device = await a.registerDevice({
      siteId: site.id,
      zoneId,
      name: "IP camera",
      deviceType: "IP_CAMERA",
      supplierName: "Test supplier",
      capabilities: ["LIVE_VIDEO", "MOTION", "LIVE_VIDEO"],
      connectionMethod: "ONVIF",
    });
    expect(device.protocolStatus).toBe("UNVERIFIED");
    const listed = (await a.listDevices({ siteId: site.id }))[0];
    expect(listed.zoneId).toBe(zoneId);
    expect(listed.zoneName).toBe("منطقة اختبار");
    expect(listed.supplierName).toBe("Test supplier");
    expect(listed.capabilities).toEqual(["LIVE_VIDEO", "MOTION"]);
    expect(listed.capabilitySource).toBe("DECLARED");
    expect(listed.protocolStatus).toBe("UNVERIFIED");
    expect(listed.protocolVerifiedAt).toBeNull();

    const otherSite = await a.saveSite({
      code: "OTHER-SITE",
      name: "Other site",
      profile: { type: "branch" },
    });
    await expect(
      a.registerDevice({
        siteId: otherSite.id,
        zoneId,
        name: "Wrong zone",
        deviceType: "IP_CAMERA",
        capabilities: [],
        connectionMethod: "RTSP",
      })
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(
      db.execute(sql`INSERT INTO tenant_devices(
        id,tenant_id,branch_id,zone_id,name,device_type,created_by
      ) VALUES(${randomUUID()},${A},${otherSite.id},${zoneId},'Bad zone','IP_CAMERA',${userIds.get(A)!})`)
    ).rejects.toThrow();
    await a.archiveDevice({ id: device.id });
  });

  it("validates input, denies anonymous and read-only writes, rejects credential payloads", async () => {
    const { siteOperationsRouter } = await import("./siteOperations");
    await expect(
      siteOperationsRouter.createCaller({ user: null } as never).listSites()
    ).rejects.toMatchObject({ code: "UNAUTHORIZED" });
    const reader = siteOperationsRouter.createCaller({
      user: { id: 9672, tenantId: A, role: "user", tenantRole: "read_only" },
    } as never);
    await expect(
      reader.saveSite({
        code: "READONLY",
        name: "Denied",
        profile: { type: "factory" },
      })
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(
      a.saveSite({
        code: "X",
        name: "Invalid GPS",
        profile: { type: "factory", latitude: 999 },
      })
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
    await expect(
      a.registerDevice({
        siteId: 1,
        name: "DVR",
        deviceType: "DVR",
        password: "not-allowed",
      } as never)
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
  });
  it("uses permission-filtered, tenant-scoped counts and records mutation audit", async () => {
    const { operationsSnapshot } =
      await import("../services/operationsSnapshot");
    const access = {
      enabledModules: ["locations", "inventory", "hr", "monitoring"] as never,
      permissions: ["locations", "inventory", "hr", "monitoring"],
    };
    const own = await operationsSnapshot({ ...access, tenantId: A });
    const other = await operationsSnapshot({ ...access, tenantId: B });
    expect(own.metrics.find(m => m.key === "sites")?.value).toBe(1);
    expect(other.metrics.find(m => m.key === "sites")?.value).toBe(0);
    expect(own.metrics.every(m => m.state !== "UNAVAILABLE")).toBe(true);
    expect(
      (await operationsSnapshot({ ...access, tenantId: A, permissions: [] }))
        .metrics
    ).toEqual([]);
    const audit = await db.execute(
      sql`SELECT count(*)::int count FROM business_onboarding_audit_log WHERE tenant_id=${A} AND action IN ('SITE_CREATED','SITE_UPDATED','DEVICE_REGISTERED','DEVICE_ARCHIVED')`
    );
    expect(audit.rows[0].count).toBe(7);
    expect((await a.timeline()).length).toBe(7);
    expect(await b.timeline()).toEqual([]);
  });
  it("connects site, warehouse, stock movement, employee and operations overview", async () => {
    const site = (await a.listSites())[0];
    const { inventoryRouter } = await import("./inventory");
    const inv = inventoryRouter.createCaller(ctx(A)),
      other = inventoryRouter.createCaller(ctx(B));
    await expect(
      other.createWarehouse({ name: "Invalid", code: "BAD", branchId: site.id })
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(db.execute(sql`INSERT INTO warehouses(tenant_id,name,code,branch_id) VALUES(${B},'Invalid site','INVALID-SITE',${site.id})`)).rejects.toThrow();
    const wh = await inv.createWarehouse({
      name: "Test warehouse",
      code: "FACTORY-WH",
      branchId: site.id,
    });
    await expect(
      other.createItem({ name: "Cross site", sku: "BAD", branchId: site.id })
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
    const item = await inv.createItem({
      name: "Incense test material",
      sku: "TEST-INCENSE",
      warehouseId: wh!.id,
      branchId: site.id,
      quantity: 5,
    });
    await inv.moveStock({
      sector: "inventory",
      itemId: item!.id,
      type: "sale",
      quantity: 2,
      reference: "TEST-DISPATCH",
    });
    const movement = (
      await inv.listMovements({ itemId: item!.id, limit: 50 })
    )[0] as Record<string, unknown>;
    expect(movement.site_id).toBe(site.id);
    expect(movement.user_id).toBe(userIds.get(A));
    expect(movement.organization_id).toBe(A);
    const { hrRouter } = await import("./hr");
    await expect(
      hrRouter
        .createCaller(ctx(B))
        .createEmployee({
          employeeNo: "BAD",
          name: "Cross site",
          siteId: site.id,
        })
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
    const employee = await hrRouter
      .createCaller(ctx(A))
      .createEmployee({
        employeeNo: "TEST-EMP",
        name: "Test employee",
        siteId: site.id,
        shift: "Morning",
      });
    const row = await db.execute(
      sql`SELECT branch_id,shift_label FROM employees WHERE tenant_id=${A} AND id=${employee.id}`
    );
    expect(row.rows[0].branch_id).toBe(site.id);
    expect(row.rows[0].shift_label).toBe("Morning");
    const snapshot = await a.overview();
    expect(snapshot.metrics.find(m => m.key === "employees")?.value).toBe(1);
    expect(snapshot.metrics.find(m => m.key === "products")?.value).toBe(1);
    expect(snapshot.metrics.find(m => m.key === "movementsToday")?.value).toBe(
      1
    );
    expect(
      (await b.overview()).metrics.find(m => m.key === "products")?.value
    ).toBe(0);
  });
});
