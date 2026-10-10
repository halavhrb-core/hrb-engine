import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const url = process.env.DATABASE_URL ?? "";
const suite = url.startsWith("postgres") ? describe : describe.skip;
const A = "alerts-test-a";
const B = "alerts-test-b";

let db: NonNullable<Awaited<ReturnType<typeof import("../db").getDb>>>;
let a: ReturnType<
  typeof import("./operationalAlerts").operationalAlertsRouter.createCaller
>;
let b: typeof a;
const userIds = new Map<string, number>();
let branchA = 0;
let itemA = 0;
let taskA = 0;
let attendanceA = 0;
let sessionA = "";

const ctx = (tenantId: string) =>
  ({
    user: {
      id: userIds.get(tenantId)!,
      tenantId,
      role: "admin",
      tenantRole: "owner",
      status: "active",
      openId: `alerts-${tenantId}`,
    },
  }) as never;

suite("operational alert engine persistence and tenant isolation", () => {
  beforeAll(async () => {
    if (!/test|verify|acceptance/.test(new URL(url).pathname)) {
      throw new Error("Disposable database required");
    }
    const { getDb } = await import("../db");
    db = (await getDb())!;

    for (const tenantId of [A, B]) {
      await db.execute(sql`
        INSERT INTO tenants(id,name,plan,is_active,settings)
        VALUES(
          ${tenantId},${tenantId},'full_platform',true,
          '{"enterprise":{"enabledModules":["alerts","locations","monitoring","inventory","hr","projects"]}}'::jsonb
        )
      `);
      await db.execute(sql`
        INSERT INTO tenant_registrations
          (tenant_id,legal_name,verification_status,verified_at,verified_by,evidence)
        VALUES(${tenantId},${tenantId},'VERIFIED',now(),'test','{}'::jsonb)
      `);
      await db.execute(sql`
        INSERT INTO tenant_subscriptions
          (tenant_id,plan_code,status,activated_at,auto_renew)
        VALUES(${tenantId},'FULL_PLATFORM','ACTIVE',now(),false)
      `);
      await db.execute(sql`
        INSERT INTO legal_data_admissions
          (tenant_id,status,isolation_revision,privacy_notice_version,dpa_version,
           retention_policy_version,incident_response_version,data_residency_reviewed,
           cross_border_processing,approved_by,approved_at,evidence)
        VALUES(
          ${tenantId},'APPROVED','TEST','TEST','TEST','TEST','TEST',
          true,false,'test',now(),'{}'::jsonb
        )
      `);
      const user = await db.execute(sql`
        INSERT INTO users(openid,name,loginmethod,role,tenant_id,status)
        VALUES(${`alerts-${tenantId}`},'Alert Admin','test','admin',${tenantId},'active')
        RETURNING id
      `);
      userIds.set(tenantId, Number(user.rows[0].id));
    }

    const branch = await db.execute(sql`
      INSERT INTO branches(tenant_id,code,name,is_active)
      VALUES(${A},'A','Factory A',true)
      RETURNING id
    `);
    branchA = Number(branch.rows[0].id);

    await db.execute(sql`
      INSERT INTO branches(tenant_id,code,name,is_active)
      VALUES(${B},'B','Factory B',true)
    `);

    await db.execute(sql`
      INSERT INTO tenant_devices
        (id,tenant_id,branch_id,name,device_type,connection_method,last_seen_at,
         verified_status,created_by)
      VALUES(
        ${randomUUID()},${A},${branchA},'DVR A','DVR','NETWORK',
        now()-interval '10 minutes','ONLINE',${userIds.get(A)!}
      )
    `);

    const warehouse = await db.execute(sql`
      INSERT INTO warehouses(tenant_id,name,code,branch_id,is_active)
      VALUES(${A},'Main','MAIN',${branchA},true)
      RETURNING id
    `);
    const item = await db.execute(sql`
      INSERT INTO inventory_items
        (tenant_id,warehouse_id,branch_id,sku,name,quantity,min_quantity,reorder_point,is_active)
      VALUES(${A},${Number(warehouse.rows[0].id)},${branchA},'LOW-1','Low Item',2,5,5,true)
      RETURNING id
    `);
    itemA = Number(item.rows[0].id);

    const employee = await db.execute(sql`
      INSERT INTO employees(tenant_id,name,role,status,branch_id)
      VALUES(${A},'Late Employee','Worker','active',${branchA})
      RETURNING id
    `);
    const attendance = await db.execute(sql`
      INSERT INTO attendance_records(tenant_id,employee_id,date,status,check_in)
      VALUES(
        ${A},${Number(employee.rows[0].id)},
        (now() AT TIME ZONE 'Asia/Riyadh')::date,'late',now()
      )
      RETURNING id
    `);
    attendanceA = Number(attendance.rows[0].id);

    const project = await db.execute(sql`
      INSERT INTO projects(tenant_id,name,status)
      VALUES(${A},'Alert Project','active')
      RETURNING id
    `);
    const task = await db.execute(sql`
      INSERT INTO project_tasks
        (tenant_id,project_id,title,status,priority,due_date)
      VALUES(
        ${A},${Number(project.rows[0].id)},'Overdue task','todo','high',
        (now() AT TIME ZONE 'Asia/Riyadh')::date-1
      )
      RETURNING id
    `);
    taskA = Number(task.rows[0].id);

    sessionA = randomUUID();
    await db.execute(sql`
      INSERT INTO smart_capture_sessions
        (session_id,tenant_id,branch_id,title,target_type,status,capture_plan,
         required_count,completed_count,completion_percent,created_by_user_id)
      VALUES(
        ${sessionA}::uuid,${A},${branchA},'Incomplete scan','factory',
        'IN_PROGRESS','[]'::jsonb,4,1,25,${userIds.get(A)!}
      )
    `);

    const { operationalAlertsRouter } = await import("./operationalAlerts");
    a = operationalAlertsRouter.createCaller(ctx(A));
    b = operationalAlertsRouter.createCaller(ctx(B));
  });

  afterAll(async () => {
    if (!db) return;
    for (const tenantId of [A, B]) {
      await db.execute(
        sql`DELETE FROM tenant_operational_alerts WHERE tenant_id=${tenantId}`
      );
      await db.execute(
        sql`DELETE FROM smart_capture_items WHERE tenant_id=${tenantId}`
      );
      await db.execute(
        sql`DELETE FROM smart_capture_sessions WHERE tenant_id=${tenantId}`
      );
      await db.execute(
        sql`DELETE FROM tenant_devices WHERE tenant_id=${tenantId}`
      );
      await db.execute(
        sql`DELETE FROM attendance_records WHERE tenant_id=${tenantId}`
      );
      await db.execute(
        sql`DELETE FROM project_tasks WHERE tenant_id=${tenantId}`
      );
      await db.execute(sql`DELETE FROM projects WHERE tenant_id=${tenantId}`);
      await db.execute(
        sql`DELETE FROM inventory_movements WHERE tenant_id=${tenantId}`
      );
      await db.execute(
        sql`DELETE FROM inventory_items WHERE tenant_id=${tenantId}`
      );
      await db.execute(sql`DELETE FROM warehouses WHERE tenant_id=${tenantId}`);
      await db.execute(sql`DELETE FROM employees WHERE tenant_id=${tenantId}`);
      await db.execute(
        sql`DELETE FROM business_onboarding_audit_log WHERE tenant_id=${tenantId}`
      );
      await db.execute(sql`DELETE FROM branches WHERE tenant_id=${tenantId}`);
      await db.execute(
        sql`DELETE FROM legal_data_admissions WHERE tenant_id=${tenantId}`
      );
      await db.execute(
        sql`DELETE FROM tenant_subscriptions WHERE tenant_id=${tenantId}`
      );
      await db.execute(
        sql`DELETE FROM tenant_registrations WHERE tenant_id=${tenantId}`
      );
      await db.execute(sql`DELETE FROM users WHERE tenant_id=${tenantId}`);
      await db.execute(sql`DELETE FROM tenants WHERE id=${tenantId}`);
    }
  });

  it("derives only real tenant A conditions and exposes none to tenant B", async () => {
    const result = await a.reconcile();
    expect(result.observed).toBe(5);
    expect(result.autoResolved).toBe(0);

    const open = await a.list({ state: "OPEN", limit: 100 });
    expect(open).toHaveLength(5);
    expect(new Set(open.map(row => String(row.alertType)))).toEqual(
      new Set([
        "DEVICE_OFFLINE",
        "LOW_STOCK",
        "TASK_OVERDUE",
        "ATTENDANCE_ISSUE",
        "SITE_SCAN_INCOMPLETE",
      ])
    );
    expect(await b.list({ state: "OPEN", limit: 100 })).toEqual([]);
  });

  it("prevents a cross-tenant alert-to-site relationship at the database layer", async () => {
    await expect(
      db.execute(sql`
        INSERT INTO tenant_operational_alerts
          (alert_id,tenant_id,branch_id,alert_type,severity,dedupe_key,title,detail,source_type)
        VALUES(
          ${randomUUID()},${B},${branchA},'LOW_STOCK','HIGH','cross-tenant',
          'Bad','Bad','test'
        )
      `)
    ).rejects.toThrow();
  });

  it("acknowledges with tenant audit and cannot mutate another tenant alert", async () => {
    const own = await a.list({ state: "OPEN", limit: 100 });
    const alertId = String(own[0].alertId);

    await expect(b.acknowledge({ alertId })).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
    await a.acknowledge({ alertId });

    const audit = await db.execute(sql`
      SELECT count(*)::int AS count
      FROM business_onboarding_audit_log
      WHERE tenant_id=${A}
        AND action='ALERT_ACKNOWLEDGED'
        AND subject_ref=${alertId}
    `);
    expect(audit.rows[0].count).toBe(1);
  });

  it("auto-resolves conditions once their underlying source is healthy", async () => {
    await db.execute(sql`
      UPDATE tenant_devices
      SET last_seen_at=now(),verified_status='ONLINE'
      WHERE tenant_id=${A}
    `);
    await db.execute(sql`
      UPDATE inventory_items
      SET quantity=20
      WHERE tenant_id=${A} AND id=${itemA}
    `);
    await db.execute(sql`
      UPDATE project_tasks
      SET status='completed'
      WHERE tenant_id=${A} AND id=${taskA}
    `);
    await db.execute(sql`
      UPDATE attendance_records
      SET status='present'
      WHERE tenant_id=${A} AND id=${attendanceA}
    `);
    await db.execute(sql`
      UPDATE smart_capture_sessions
      SET status='COMPLETED',completed_count=4,completion_percent=100
      WHERE tenant_id=${A} AND session_id=${sessionA}::uuid
    `);

    const result = await a.reconcile();
    expect(result.observed).toBe(0);
    expect(result.autoResolved).toBe(5);
    expect(await a.list({ state: "OPEN", limit: 100 })).toEqual([]);
    expect(await a.list({ state: "ACKNOWLEDGED", limit: 100 })).toEqual([]);
    expect(await a.list({ state: "RESOLVED", limit: 100 })).toHaveLength(5);
  });
});
