import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import type { User } from "../../drizzle/schema";

const DB_URL = process.env.DATABASE_URL ?? "";
const d = DB_URL.startsWith("postgres") ? describe : describe.skip;
const tenantA = `hr-test-a-${Date.now().toString(36)}`;
const tenantB = `hr-test-b-${Date.now().toString(36)}`;
let db: Awaited<ReturnType<typeof import("../db").getDb>>;
let employeeA = 0;
let leaveA = 0;

function context(tenantId: string, id: number) {
  return {
    user: {
      id,
      openId: `hr-operational:${tenantId}`,
      role: "admin",
      tenantId,
      status: "active",
    } as unknown as User,
  };
}

d("HR operational router — PostgreSQL and tenant isolation", () => {
  beforeAll(async () => {
    const { getDb } = await import("../db");
    db = await getDb();
    if (!db) throw new Error("test database unavailable");
    await db.execute(sql`
      INSERT INTO tenants (id, name, plan, is_active)
      VALUES
        (${tenantA}, 'HR Test A', 'full_platform', true),
        (${tenantB}, 'HR Test B', 'full_platform', true)
      ON CONFLICT (id) DO UPDATE SET plan = 'full_platform', is_active = true
    `);
  }, 60_000);

  afterAll(async () => {
    if (!db) return;
    await db.execute(sql`DELETE FROM attendance_records WHERE tenant_id IN (${tenantA}, ${tenantB})`);
    await db.execute(sql`DELETE FROM leave_requests WHERE tenant_id IN (${tenantA}, ${tenantB})`);
    await db.execute(sql`DELETE FROM employees WHERE tenant_id IN (${tenantA}, ${tenantB})`);
    await db.execute(sql`DELETE FROM tenants WHERE id IN (${tenantA}, ${tenantB})`);
  }, 60_000);

  it("creates and reads employees only inside the authenticated tenant", async () => {
    const { appRouter } = await import("../routers");
    const a = appRouter.createCaller(context(tenantA, 81_001) as never);
    const b = appRouter.createCaller(context(tenantB, 81_002) as never);

    const created = await a.hr.createEmployee({
      employeeNo: "A-001",
      name: "موظف اختبار أ",
      department: "Operations",
      salary: 7500,
      email: "hr-a@example.invalid",
    });
    expect(created.success).toBe(true);
    expect(created.id).toBeGreaterThan(0);
    employeeA = created.id;

    const listA = await a.hr.listEmployees({ search: "A-001" });
    const listB = await b.hr.listEmployees({ search: "A-001" });
    expect(listA).toHaveLength(1);
    expect((listA[0] as { tenant_id: string }).tenant_id).toBe(tenantA);
    expect(listB).toHaveLength(0);

    const statsA = await a.hr.getStats();
    const statsB = await b.hr.getStats();
    expect(statsA.total).toBe(1);
    expect(statsA.total_payroll).toBe(7500);
    expect(statsB.total).toBe(0);
  }, 60_000);

  it("rejects cross-tenant leave and attendance references", async () => {
    const { appRouter } = await import("../routers");
    const a = appRouter.createCaller(context(tenantA, 81_001) as never);
    const b = appRouter.createCaller(context(tenantB, 81_002) as never);

    await expect(b.hr.createLeave({
      employeeId: employeeA,
      type: "annual",
      startDate: "2026-08-20",
      endDate: "2026-08-21",
      days: 2,
    })).rejects.toThrow("الموظف غير موجود داخل المؤسسة الحالية");

    await expect(b.hr.recordAttendance({
      employeeId: employeeA,
      date: "2026-08-20",
      status: "present",
    })).rejects.toThrow("الموظف غير موجود داخل المؤسسة الحالية");

    const leave = await a.hr.createLeave({
      employeeId: employeeA,
      type: "annual",
      startDate: "2026-08-20",
      endDate: "2026-08-21",
      days: 2,
      reason: "اختبار عزل",
    });
    leaveA = leave.id;
    expect(leaveA).toBeGreaterThan(0);

    await expect(b.hr.approveLeave({ id: leaveA, action: "approve" }))
      .rejects.toThrow("طلب الإجازة غير موجود أو عولج مسبقًا");

    const approval = await a.hr.approveLeave({ id: leaveA, action: "approve" });
    expect(approval.success).toBe(true);
    const tenantBLeaves = await b.hr.listLeaves({});
    expect(tenantBLeaves).toHaveLength(0);
  }, 60_000);

  it("uses PostgreSQL upsert semantics for one attendance row per employee/day", async () => {
    const { appRouter } = await import("../routers");
    const a = appRouter.createCaller(context(tenantA, 81_001) as never);

    const first = await a.hr.recordAttendance({
      employeeId: employeeA,
      date: "2026-08-20",
      checkIn: "2026-08-20T05:00:00.000Z",
      status: "present",
    });
    const second = await a.hr.recordAttendance({
      employeeId: employeeA,
      date: "2026-08-20",
      checkIn: "2026-08-20T05:05:00.000Z",
      checkOut: "2026-08-20T13:00:00.000Z",
      status: "present",
      notes: "updated",
    });
    expect(second.id).toBe(first.id);

    const rows = await a.hr.listAttendance({ date: "2026-08-20" });
    expect(rows).toHaveLength(1);
    expect((rows[0] as { tenant_id: string }).tenant_id).toBe(tenantA);
  }, 60_000);
});
