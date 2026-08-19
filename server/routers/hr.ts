import { TRPCError } from "@trpc/server";
import { sql } from "drizzle-orm";
import { z } from "zod";
import { enterpriseProcedure, router } from "../_core/trpc";
import { requireDb, resolveTenantId } from "./_helpers";

const hrProcedure = enterpriseProcedure("hr", "hr");

function asNumber(value: unknown): number {
  const parsed = Number(value ?? 0);
  return Number.isFinite(parsed) ? parsed : 0;
}

export const hrRouter = router({
  listEmployees: hrProcedure
    .input(z.object({
      search: z.string().trim().max(120).optional(),
      department: z.string().trim().max(120).optional(),
      status: z.enum(["active", "leave", "terminated"]).optional(),
    }))
    .query(async ({ ctx, input }) => {
      const db = await requireDb();
      const tenantId = resolveTenantId(ctx.user);
      const search = input.search || null;
      const department = input.department || null;
      const status = input.status || null;

      const result = await db.execute(sql`
        SELECT
          id, tenant_id, employee_no, name, name_en, national_id, job_title,
          department, hire_date, salary, phone, email, role, status, createdat
        FROM employees
        WHERE tenant_id = ${tenantId}
          AND (
            ${search}::text IS NULL
            OR name ILIKE '%' || ${search} || '%'
            OR COALESCE(employee_no, '') ILIKE '%' || ${search} || '%'
            OR COALESCE(email, '') ILIKE '%' || ${search} || '%'
          )
          AND (${department}::text IS NULL OR department = ${department})
          AND (${status}::text IS NULL OR status = ${status})
        ORDER BY name
        LIMIT 100
      `);
      return result.rows;
    }),

  createEmployee: hrProcedure
    .input(z.object({
      employeeNo: z.string().trim().min(1).max(64),
      name: z.string().trim().min(2).max(100),
      nameEn: z.string().trim().max(120).optional(),
      nationalId: z.string().trim().max(32).optional(),
      jobTitle: z.string().trim().max(120).optional(),
      department: z.string().trim().max(120).optional(),
      hireDate: z.string().date().optional(),
      salary: z.number().min(0).max(99999999).default(0),
      phone: z.string().trim().max(20).optional(),
      email: z.string().email().max(320).optional(),
    }))
    .mutation(async ({ ctx, input }) => {
      const db = await requireDb();
      const tenantId = resolveTenantId(ctx.user);
      try {
        const result = await db.execute(sql`
          INSERT INTO employees (
            tenant_id, employee_no, name, name_en, national_id, job_title,
            department, hire_date, salary, phone, email
          ) VALUES (
            ${tenantId}, ${input.employeeNo}, ${input.name}, ${input.nameEn ?? null},
            ${input.nationalId ?? null}, ${input.jobTitle ?? null}, ${input.department ?? null},
            ${input.hireDate ?? null}::date, ${input.salary}, ${input.phone ?? null}, ${input.email ?? null}
          )
          RETURNING id
        `);
        return { success: true, id: Number((result.rows[0] as { id?: unknown } | undefined)?.id ?? 0) };
      } catch (error) {
        const code = (error as { code?: string }).code;
        if (code === "23505") {
          throw new TRPCError({ code: "CONFLICT", message: "رقم الموظف مستخدم داخل هذه المؤسسة" });
        }
        throw error;
      }
    }),

  getStats: hrProcedure.query(async ({ ctx }) => {
    const db = await requireDb();
    const tenantId = resolveTenantId(ctx.user);
    const [employeeResult, leaveResult] = await Promise.all([
      db.execute(sql`
        SELECT
          COUNT(*)::int AS total,
          COUNT(*) FILTER (WHERE status = 'active')::int AS active,
          COALESCE(SUM(salary), 0) AS total_payroll,
          COUNT(DISTINCT department) FILTER (WHERE department IS NOT NULL)::int AS departments
        FROM employees
        WHERE tenant_id = ${tenantId}
      `),
      db.execute(sql`
        SELECT COUNT(*)::int AS pending_leaves
        FROM leave_requests
        WHERE tenant_id = ${tenantId} AND status = 'pending'
      `),
    ]);
    const employees = (employeeResult.rows[0] ?? {}) as Record<string, unknown>;
    const leaves = (leaveResult.rows[0] ?? {}) as Record<string, unknown>;
    return {
      total: asNumber(employees.total),
      active: asNumber(employees.active),
      total_payroll: asNumber(employees.total_payroll),
      departments: asNumber(employees.departments),
      pending_leaves: asNumber(leaves.pending_leaves),
    };
  }),

  listLeaves: hrProcedure
    .input(z.object({
      status: z.enum(["pending", "approved", "rejected"]).optional(),
      employeeId: z.number().int().positive().optional(),
    }))
    .query(async ({ ctx, input }) => {
      const db = await requireDb();
      const tenantId = resolveTenantId(ctx.user);
      const status = input.status || null;
      const employeeId = input.employeeId ?? null;
      const result = await db.execute(sql`
        SELECT
          l.id, l.tenant_id, l.employee_id, l.leave_type, l.start_date, l.end_date,
          l.days, l.reason, l.status, l.approved_by, l.approved_at, l.created_at,
          e.name AS employee_name, e.department
        FROM leave_requests l
        JOIN employees e ON e.id = l.employee_id AND e.tenant_id = l.tenant_id
        WHERE l.tenant_id = ${tenantId}
          AND (${status}::text IS NULL OR l.status = ${status})
          AND (${employeeId}::int IS NULL OR l.employee_id = ${employeeId})
        ORDER BY l.created_at DESC
        LIMIT 50
      `);
      return result.rows;
    }),

  createLeave: hrProcedure
    .input(z.object({
      employeeId: z.number().int().positive(),
      type: z.string().trim().min(1).max(32).default("annual"),
      startDate: z.string().date(),
      endDate: z.string().date(),
      days: z.number().int().min(1).max(366),
      reason: z.string().trim().max(2000).optional(),
    }))
    .mutation(async ({ ctx, input }) => {
      const db = await requireDb();
      const tenantId = resolveTenantId(ctx.user);
      const result = await db.execute(sql`
        INSERT INTO leave_requests (
          tenant_id, employee_id, leave_type, start_date, end_date, days, reason
        )
        SELECT
          ${tenantId}, e.id, ${input.type}, ${input.startDate}::date, ${input.endDate}::date,
          ${input.days}, ${input.reason ?? null}
        FROM employees e
        WHERE e.id = ${input.employeeId} AND e.tenant_id = ${tenantId}
        RETURNING id
      `);
      if (result.rows.length !== 1) {
        throw new TRPCError({ code: "NOT_FOUND", message: "الموظف غير موجود داخل المؤسسة الحالية" });
      }
      return { success: true, id: Number((result.rows[0] as { id: unknown }).id) };
    }),

  approveLeave: hrProcedure
    .input(z.object({
      id: z.number().int().positive(),
      action: z.enum(["approve", "reject"]),
    }))
    .mutation(async ({ ctx, input }) => {
      const db = await requireDb();
      const tenantId = resolveTenantId(ctx.user);
      const status = input.action === "approve" ? "approved" : "rejected";
      const result = await db.execute(sql`
        UPDATE leave_requests
        SET status = ${status}, approved_by = ${ctx.user.openId}, approved_at = now()
        WHERE id = ${input.id} AND tenant_id = ${tenantId} AND status = 'pending'
        RETURNING id
      `);
      if (result.rows.length !== 1) {
        throw new TRPCError({ code: "NOT_FOUND", message: "طلب الإجازة غير موجود أو عولج مسبقًا" });
      }
      return { success: true };
    }),

  listAttendance: hrProcedure
    .input(z.object({
      date: z.string().date().optional(),
      employeeId: z.number().int().positive().optional(),
    }))
    .query(async ({ ctx, input }) => {
      const db = await requireDb();
      const tenantId = resolveTenantId(ctx.user);
      const date = input.date || null;
      const employeeId = input.employeeId ?? null;
      const result = await db.execute(sql`
        SELECT
          a.id, a.tenant_id, a.employee_id, a.date, a.check_in, a.check_out,
          a.status, a.notes, a.created_at, e.name AS employee_name, e.department
        FROM attendance_records a
        JOIN employees e ON e.id = a.employee_id AND e.tenant_id = a.tenant_id
        WHERE a.tenant_id = ${tenantId}
          AND (${date}::date IS NULL OR a.date = ${date}::date)
          AND (${employeeId}::int IS NULL OR a.employee_id = ${employeeId})
        ORDER BY a.date DESC, e.name
        LIMIT 100
      `);
      return result.rows;
    }),

  recordAttendance: hrProcedure
    .input(z.object({
      employeeId: z.number().int().positive(),
      date: z.string().date(),
      checkIn: z.string().datetime().optional(),
      checkOut: z.string().datetime().optional(),
      status: z.string().trim().min(1).max(16).default("present"),
      notes: z.string().trim().max(2000).optional(),
    }))
    .mutation(async ({ ctx, input }) => {
      const db = await requireDb();
      const tenantId = resolveTenantId(ctx.user);
      const result = await db.execute(sql`
        INSERT INTO attendance_records (
          tenant_id, employee_id, date, check_in, check_out, status, notes
        )
        SELECT
          ${tenantId}, e.id, ${input.date}::date, ${input.checkIn ?? null}::timestamp,
          ${input.checkOut ?? null}::timestamp, ${input.status}, ${input.notes ?? null}
        FROM employees e
        WHERE e.id = ${input.employeeId} AND e.tenant_id = ${tenantId}
        ON CONFLICT (tenant_id, employee_id, date) DO UPDATE SET
          check_in = EXCLUDED.check_in,
          check_out = EXCLUDED.check_out,
          status = EXCLUDED.status,
          notes = EXCLUDED.notes
        RETURNING id
      `);
      if (result.rows.length !== 1) {
        throw new TRPCError({ code: "NOT_FOUND", message: "الموظف غير موجود داخل المؤسسة الحالية" });
      }
      return { success: true, id: Number((result.rows[0] as { id: unknown }).id) };
    }),
});
