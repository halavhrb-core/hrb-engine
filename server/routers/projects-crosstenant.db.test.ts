/**
 * Executing PostgreSQL proof for the projects namespace.
 *
 * The legacy router used tenant_id=1, unscoped reads and MySQL-era column
 * names. This suite proves the replacement against two real tenants before the
 * namespace is allowed out of the legacy fail-closed list.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import type { User } from "../../drizzle/schema";

const DB_URL = process.env.DATABASE_URL ?? "";
const RUN = DB_URL.startsWith("postgres");
const d = RUN ? describe : describe.skip;

const TENANT_A = "projects-isolation-a";
const TENANT_B = "projects-isolation-b";

function callerFor(tenantId: string): { user: User } {
  return {
    user: {
      id: tenantId === TENANT_A ? 9_501 : 9_502,
      openId: `projects-test:${tenantId}`,
      role: "admin",
      tenantId,
      status: "active",
    } as unknown as User,
  };
}

let db: Awaited<ReturnType<typeof import("../db").getDb>>;
let projectA = 0;
let projectB = 0;
let employeeA = 0;
let employeeB = 0;

d("projects router — cross-tenant PostgreSQL proof", () => {
  beforeAll(async () => {
    const { getDb } = await import("../db");
    db = await getDb();
    if (!db) throw new Error("database unavailable");

    for (const tenantId of [TENANT_A, TENANT_B]) {
      await db.execute(sql`
        INSERT INTO tenants (id, name, plan, is_active, settings)
        VALUES (
          ${tenantId},
          ${tenantId},
          'full_platform',
          true,
          '{"enabledModules":["construction"]}'::jsonb
        )
        ON CONFLICT (id) DO UPDATE SET
          is_active = true,
          settings = EXCLUDED.settings
      `);
    }

    const ea = await db.execute(sql`
      INSERT INTO employees (tenant_id, name, role, status)
      VALUES (${TENANT_A}, 'مهندس مشروع أ', 'admin', 'active')
      RETURNING id
    `);
    employeeA = Number(ea.rows[0]?.id);

    const eb = await db.execute(sql`
      INSERT INTO employees (tenant_id, name, role, status)
      VALUES (${TENANT_B}, 'مهندس مشروع ب', 'admin', 'active')
      RETURNING id
    `);
    employeeB = Number(eb.rows[0]?.id);

    const pa = await db.execute(sql`
      INSERT INTO projects (tenant_id, name, status, budget, spent, progress)
      VALUES (${TENANT_A}, 'مشروع العزل أ', 'active', 1000, 100, 10)
      RETURNING id
    `);
    projectA = Number(pa.rows[0]?.id);

    const pb = await db.execute(sql`
      INSERT INTO projects (tenant_id, name, status, budget, spent, progress)
      VALUES (${TENANT_B}, 'مشروع العزل ب', 'active', 9000, 900, 90)
      RETURNING id
    `);
    projectB = Number(pb.rows[0]?.id);

    await db.execute(sql`
      INSERT INTO project_tasks (
        tenant_id, project_id, title, status, priority, assigned_to
      )
      VALUES
        (${TENANT_A}, ${projectA}, 'مهمة أ', 'todo', 'medium', ${employeeA}),
        (${TENANT_B}, ${projectB}, 'مهمة ب', 'todo', 'medium', ${employeeB})
    `);
  }, 60_000);

  afterAll(async () => {
    if (!db) return;
    for (const tenantId of [TENANT_A, TENANT_B]) {
      await db.execute(sql`DELETE FROM project_tasks WHERE tenant_id = ${tenantId}`);
      await db.execute(sql`DELETE FROM projects WHERE tenant_id = ${tenantId}`);
      await db.execute(sql`DELETE FROM employees WHERE tenant_id = ${tenantId}`);
      await db.execute(sql`DELETE FROM tenants WHERE id = ${tenantId}`);
    }
  }, 60_000);

  it("list returns only the caller tenant", async () => {
    const { projectsRouter } = await import("./projects");
    const a = await projectsRouter.createCaller(callerFor(TENANT_A) as never).list({});
    const b = await projectsRouter.createCaller(callerFor(TENANT_B) as never).list({});

    expect(a.length).toBeGreaterThan(0);
    expect(b.length).toBeGreaterThan(0);
    expect(a.every((row: any) => row.tenant_id === TENANT_A)).toBe(true);
    expect(b.every((row: any) => row.tenant_id === TENANT_B)).toBe(true);

    const idsA = new Set(a.map((row: any) => Number(row.id)));
    expect(b.some((row: any) => idsA.has(Number(row.id)))).toBe(false);
  }, 60_000);

  it("create writes the caller tenant and maps legacy contractValue to budget", async () => {
    const { projectsRouter } = await import("./projects");
    const caller = projectsRouter.createCaller(callerFor(TENANT_A) as never);
    const created = await caller.create({
      name: "مشروع جديد أ",
      contractValue: 12345,
      startDate: "2026-09-01",
      endDate: "2026-12-31",
    });

    const check = await db!.execute(sql`
      SELECT tenant_id, budget
      FROM projects
      WHERE id = ${created.id}
    `);
    expect(check.rows[0]?.tenant_id).toBe(TENANT_A);
    expect(Number(check.rows[0]?.budget)).toBe(12345);
  }, 60_000);

  it("updateProgress cannot mutate another tenant project", async () => {
    const { projectsRouter } = await import("./projects");
    const a = projectsRouter.createCaller(callerFor(TENANT_A) as never);

    await expect(
      a.updateProgress({ id: projectB, progress: 1 }),
    ).rejects.toThrow("المشروع غير موجود داخل المؤسسة الحالية");

    const check = await db!.execute(sql`
      SELECT progress FROM projects WHERE id = ${projectB}
    `);
    expect(Number(check.rows[0]?.progress)).toBe(90);
  }, 60_000);

  it("listTasks cannot read another tenant project tasks", async () => {
    const { projectsRouter } = await import("./projects");
    const a = projectsRouter.createCaller(callerFor(TENANT_A) as never);
    const foreign = await a.listTasks({ projectId: projectB });
    expect(foreign).toEqual([]);

    const own = await a.listTasks({ projectId: projectA });
    expect(own.length).toBeGreaterThan(0);
    expect(own.every((row: any) => row.tenant_id === TENANT_A)).toBe(true);
  }, 60_000);

  it("createTask refuses a foreign project and a foreign assignee", async () => {
    const { projectsRouter } = await import("./projects");
    const a = projectsRouter.createCaller(callerFor(TENANT_A) as never);

    await expect(
      a.createTask({ projectId: projectB, title: "اختراق مشروع ب" }),
    ).rejects.toThrow("المشروع غير موجود داخل المؤسسة الحالية");

    await expect(
      a.createTask({
        projectId: projectA,
        title: "إسناد عابر",
        assignedTo: employeeB,
      }),
    ).rejects.toThrow("الموظف المسند إليه غير موجود داخل المؤسسة الحالية");
  }, 60_000);

  it("getStats is computed only from the caller tenant", async () => {
    const { projectsRouter } = await import("./projects");
    const a = await projectsRouter.createCaller(callerFor(TENANT_A) as never).getStats();

    const expected = await db!.execute(sql`
      SELECT COUNT(*)::int AS n, COALESCE(SUM(budget), 0) AS budget
      FROM projects
      WHERE tenant_id = ${TENANT_A}
    `);
    expect(a.total).toBe(Number(expected.rows[0]?.n ?? 0));
    expect(a.totalBudget).toBe(Number(expected.rows[0]?.budget ?? 0));
    expect(a.totalBudget).not.toBe(9000);
  }, 60_000);
});