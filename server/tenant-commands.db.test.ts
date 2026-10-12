import { beforeAll, afterEach, describe, it, expect, vi } from "vitest";
import { sql } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import { getDb } from "./db";
import { tenantAdvisorRouter } from "./routers/tenantAdvisor";
import { siteOperationsRouter } from "./routers/siteOperations";
import { inventoryRouter } from "./routers/inventory";
import type { TrpcContext } from "./_core/context";
const url = process.env.DATABASE_URL || "",
  suite = url.startsWith("postgres") ? describe : describe.skip;
const a = "cmd-a-" + Date.now(),
  b = "cmd-b-" + Date.now();
let db: NonNullable<Awaited<ReturnType<typeof getDb>>>;
const user = new Map<string, number>(),
  site = new Map<string, number>(),
  warehouse = new Map<string, number>();
function context(
  tenant = a,
  role = "admin",
  id = user.get(tenant)
): TrpcContext {
  return {
    user: {
      id,
      tenantId: tenant,
      role,
      tenantRole: role === "admin" ? "owner" : "readonly_manager",
      status: "active",
      openId: tenant,
    },
    req: { headers: {} },
    res: {},
  } as unknown as TrpcContext;
}
const api = (tenant = a, role = "admin", id?: number) =>
  tenantAdvisorRouter.createCaller(context(tenant, role, id));
const values = (name = "Synthetic incense") => ({
  name,
  sku: "CMD-" + randomUUID().slice(0, 8),
  warehouseId: String(warehouse.get(a)),
  unit: "box",
  quantity: "24",
  unitCost: "10",
  sellPrice: "15",
  vatRate: "15",
});
const run = (
  id: string,
  v: Record<string, string>,
  requestId = randomUUID(),
  tenant = a
) =>
  api(tenant).executeCommand({
    commandId: id,
    values: v,
    requestId,
    consent: true,
  });
suite("real tenant chat execution and isolation", () => {
  afterEach(() => vi.unstubAllEnvs());
  beforeAll(async () => {
    if (!/test|verify|acceptance/.test(new URL(url).pathname))
      throw Error("DISPOSABLE_ONLY");
    db = (await getDb())!;
    for (const t of [a, b]) {
      await db.execute(
        sql`INSERT INTO tenants(id,name,plan,is_active,settings) VALUES(${t},${t},'full_platform',true,'{"enterprise":{"enabledModules":["dashboard","inventory","monitoring","locations","accounting"]}}'::jsonb)`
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
      const u = await db.execute(
        sql`INSERT INTO users(openid,name,loginmethod,role,tenant_id,status) VALUES(${t},'Synthetic','test','admin',${t},'active') RETURNING id`
      );
      user.set(t, Number(u.rows[0].id));
      const s = await siteOperationsRouter.createCaller(context(t)).saveSite({
        name: "Synthetic site",
        code: "CMD",
        profile: { type: "factory" },
      });
      site.set(t, s.id);
      const wh = await inventoryRouter
        .createCaller(context(t))
        .createWarehouse({
          name: "Synthetic warehouse",
          code: "CMD",
          branchId: s.id,
        });
      warehouse.set(t, wh.id);
    }
  });
  it("returns only permitted real references", async () => {
    const options = await api().commandOptions();
    expect(options.available).toContain("inventory.create");
    expect(options.sites.map(s => s.id)).toContain(site.get(a));
    expect(options.sites.map(s => s.id)).not.toContain(site.get(b));
  });
  it("asks only for missing fields and does not create guessed stock", async () => {
    const result = await api().ask({
      message: "أضف صنف",
      history: [],
      requestId: randomUUID(),
    });
    expect(result.status).toBe("NEEDS_INPUT");
    expect("command" in result && result.command?.id).toBe("inventory.create");
    const rows = await db.execute(
      sql`SELECT count(*)::int AS n FROM inventory_items WHERE tenant_id=${a}`
    );
    expect(rows.rows[0].n).toBe(0);
  });
  it("executes complete Arabic message without an external AI provider", async () => {
    vi.stubEnv("HRB_AI_EXTERNAL_PROCESSING_ENABLED", "false");
    const v = values("Chat incense");
    const message = `أضف صنف; الاسم: ${v.name}; الرمز: ${v.sku}; المستودع: ${v.warehouseId}; الوحدة: كرتون; الكمية: ٢٤; تكلفة الوحدة: ١٠; سعر البيع: ١٥; نسبة الضريبة: ١٥`;
    const reply = await api().ask({
      message,
      history: [],
      requestId: randomUUID(),
    });
    expect(reply.status).toBe("EXECUTED");
    const rows = await db.execute(
      sql`SELECT quantity,unit_cost FROM inventory_items WHERE tenant_id=${a} AND sku=${v.sku}`
    );
    expect(Number(rows.rows[0].quantity)).toBe(24);
    expect(Number(rows.rows[0].unit_cost)).toBe(10);
  });
  it("deduplicates concurrent delivery and rejects changed payload", async () => {
    const v = values(),
      key = randomUUID();
    await Promise.all([
      run("inventory.create", v, key),
      run("inventory.create", v, key),
    ]);
    const replay = await run("inventory.create", v, key);
    expect(replay.receipt?.deduplicated).toBe(true);
    expect(replay.status).toBe("EXECUTED");
    const rows = await db.execute(
      sql`SELECT count(*)::int AS n FROM inventory_items WHERE tenant_id=${a} AND sku=${v.sku}`
    );
    expect(rows.rows[0].n).toBe(1);
    await expect(
      run("inventory.create", { ...v, quantity: "25" }, key)
    ).rejects.toThrow();
  });
  it("refuses foreign-tenant warehouse even with its ID", async () => {
    const result = await run("inventory.create", {
      ...values(),
      warehouseId: String(warehouse.get(b)),
    });
    expect(result.status).toBe("BLOCKED");
  });
  it("refuses anonymous, read-only member, forged tenant and missing consent", async () => {
    await expect(
      tenantAdvisorRouter
        .createCaller({ user: null, req: { headers: {} }, res: {} } as never)
        .executeCommand({
          commandId: "site.create",
          values: {},
          requestId: randomUUID(),
          consent: true,
        })
    ).rejects.toThrow();
    await expect(
      api(a, "user").executeCommand({
        commandId: "inventory.create",
        values: values(),
        requestId: randomUUID(),
        consent: true,
      })
    ).rejects.toThrow();
    await expect(
      api().executeCommand({
        commandId: "inventory.create",
        values: { ...values(), tenantId: b },
        requestId: randomUUID(),
        consent: true,
      })
    ).rejects.toThrow();
    await expect(
      api().executeCommand({
        commandId: "inventory.create",
        values: values(),
        requestId: randomUUID(),
        consent: false,
      } as never)
    ).rejects.toThrow();
  });
  it("rechecks admission before writes and replay", async () => {
    await db.execute(
      sql`UPDATE legal_data_admissions SET status='LOCKED' WHERE tenant_id=${b}`
    );
    try {
      await expect(
        run(
          "site.create",
          { name: "Blocked", code: "B", type: "factory" },
          randomUUID(),
          b
        )
      ).rejects.toThrow();
    } finally {
      await db.execute(
        sql`UPDATE legal_data_admissions SET status='APPROVED' WHERE tenant_id=${b}`
      );
    }
  });
  it("creates a site and warehouse using native APIs", async () => {
    const s = await run("site.create", {
      name: "New chat site",
      code: "CHAT",
      type: "factory",
      areaM2: "150",
    });
    expect(s.status).toBe("EXECUTED");
    const w = await run("warehouse.create", {
      name: "New chat warehouse",
      code: "CHAT",
      siteId: s.receipt!.resourceId!,
    });
    expect(w.status).toBe("EXECUTED");
  });
  it("records hardware but never asserts a live connection", async () => {
    const d = await run("device.register", {
      name: "Synthetic recorder",
      siteId: String(site.get(a)),
      deviceType: "DVR",
    });
    expect(d.status).toBe("EXECUTED");
    expect(d.receipt?.details?.["حالة الاتصال"]).toBe("غير متحقق");
    const check = await run("camera.inspect", {});
    expect(check.receipt?.details?.["بث المصنع متحقق الآن"]).toBe(false);
  });
  it("creates an invitation, not a stream, and never stores its secret in receipts", async () => {
    const key = randomUUID(),
      v = {
        name: "Synthetic phone",
        siteId: String(site.get(a)),
        source: "BROWSER_CAMERA",
        allowRecording: "false",
      };
    const result = await run("live.invite", v, key);
    expect(result.status).toBe("WAITING_USER");
    expect(result.receipt?.invitePath).toContain("#invite=");
    const saved = await db.execute(
      sql`SELECT result_snapshot FROM ai_business_service_actions WHERE action_id=${result.receipt!.actionId}`
    );
    expect(JSON.stringify(saved.rows)).not.toContain("#invite=");
    expect(
      (await run("live.invite", v, key)).receipt?.invitePath
    ).toBeUndefined();
  });
  it("starts capture only with storage, never claims photos or measurements", async () => {
    for (const key of [
      "HRB_S3_ENDPOINT",
      "HRB_S3_BUCKET",
      "HRB_S3_REGION",
      "HRB_S3_ACCESS_KEY_ID",
      "HRB_S3_SECRET_ACCESS_KEY",
    ])
      vi.stubEnv(key, "synthetic-no-upload");
    const result = await run("capture.start", {
      title: "Synthetic tour",
      siteId: String(site.get(a)),
      targetType: "factory",
    });
    expect(result.status).toBe("WAITING_USER");
    expect(result.receipt?.details?.["الاكتمال"]).toBe(0);
    expect((await run("capture.status", {})).status).toBe("READ_ONLY");
  });
  it("blocks capture without storage", async () => {
    vi.stubEnv("HRB_S3_BUCKET", "");
    expect(
      (
        await run("capture.start", {
          title: "No storage",
          siteId: String(site.get(a)),
          targetType: "factory",
        })
      ).status
    ).toBe("BLOCKED");
  });
  it("extracts accounting reports without creating financial entries", async () => {
    expect((await run("accounting.trial", { asOf: "2026-10-12" })).status).toBe(
      "READ_ONLY"
    );
    expect(
      (
        await run("accounting.income", {
          dateFrom: "2026-01-01",
          dateTo: "2026-10-12",
        })
      ).status
    ).toBe("READ_ONLY");
    const rows = await db.execute(
      sql`SELECT count(*)::int AS n FROM journal_entries WHERE tenant_id=${a}`
    );
    expect(rows.rows[0].n).toBe(0);
  });
  it("history is tenant and requester scoped and has no invitation secret", async () => {
    const history = await api().commandHistory();
    expect(history.length).toBeGreaterThan(0);
    expect(JSON.stringify(history)).not.toContain("#invite=");
    expect(await api(b).commandHistory()).toEqual([]);
    expect(await api(a, "admin", user.get(a)! + 1234).commandHistory()).toEqual(
      []
    );
  });
  it("intercepts secrets before any model call", async () => {
    expect(
      (await api().ask({ message: "password: synthetic-private", history: [] }))
        .status
    ).toBe("BLOCKED");
  });
  it("does not repeat a committed effect when receipt persistence fails", async () => {
    const v = values("Interrupted receipt"),
      key = randomUUID();
    const failure = vi
      .spyOn(db, "transaction")
      .mockRejectedValueOnce(new Error("synthetic-receipt-failure"));
    let result;
    try {
      result = await run("inventory.create", v, key);
    } finally {
      failure.mockRestore();
    }
    expect(result!.status).toBe("UNVERIFIED");
    expect((await run("inventory.create", v, key)).status).toBe("UNVERIFIED");
    const rows = await db.execute(
      sql`SELECT count(*)::int AS n FROM inventory_items WHERE tenant_id=${a} AND sku=${v.sku}`
    );
    expect(rows.rows[0].n).toBe(1);
  });
  it("does not dispatch a disabled module even for an administrator", async () => {
    await db.execute(
      sql`UPDATE tenants SET settings='{"enterprise":{"enabledModules":["dashboard"]}}'::jsonb WHERE id=${b}`
    );
    try {
      await expect(
        run("camera.inspect", {}, randomUUID(), b)
      ).rejects.toThrow();
    } finally {
      await db.execute(
        sql`UPDATE tenants SET settings='{"enterprise":{"enabledModules":["dashboard","inventory","monitoring","locations","accounting"]}}'::jsonb WHERE id=${b}`
      );
    }
  });
  it("persists an audit receipt for completed work", async () => {
    const rows = await db.execute(
      sql`SELECT count(*)::int AS n FROM business_onboarding_audit_log WHERE tenant_id=${a} AND action='TENANT_COMMAND_RESULT'`
    );
    expect(Number(rows.rows[0].n)).toBeGreaterThan(5);
  });
});
