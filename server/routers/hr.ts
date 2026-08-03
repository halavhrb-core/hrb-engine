import { z } from "zod";
import { sql } from "drizzle-orm";
import { protectedProcedure, router } from "../_core/trpc";
import { getDb } from "../db";

async function q<T = Record<string, unknown>>(query: string, params: (string | number | null)[] = []): Promise<T[]> {
  const db = await getDb();
  if (!db) return [];
  let i = 0;
  const raw = query.replace(/\?/g, () => {
    const val = params[i++];
    if (val === null || val === undefined) return 'NULL';
    if (typeof val === 'string') return `'${val.replace(/'/g, "''")}'`;
    return String(val);
  });
  const result = await db.execute(sql.raw(raw)) as unknown as [T[], unknown];
  return result[0] ?? [];
}

async function qExec(query: string, params: (string | number | null)[] = []): Promise<void> {
  const db = await getDb();
  if (!db) return;
  let i = 0;
  const raw = query.replace(/\?/g, () => {
    const val = params[i++];
    if (val === null || val === undefined) return 'NULL';
    if (typeof val === 'string') return `'${val.replace(/'/g, "''")}'`;
    return String(val);
  });
  await db.execute(sql.raw(raw));
}

export const hrRouter = router({
  listEmployees: protectedProcedure.input(z.object({
    search: z.string().optional(),
    department: z.string().optional(),
    status: z.string().optional(),
  })).query(async ({ input }) => {
    let s = "SELECT * FROM employees WHERE 1=1";
    const p: (string | number | null)[] = [];
    if (input.search) { s += " AND (name LIKE ? OR employee_no LIKE ?)"; p.push(`%${input.search}%`, `%${input.search}%`); }
    if (input.department) { s += " AND department=?"; p.push(input.department); }
    if (input.status) { s += " AND status=?"; p.push(input.status); }
    s += " ORDER BY name LIMIT 100";
    return q(s, p);
  }),

  createEmployee: protectedProcedure.input(z.object({
    employeeNo: z.string().min(1),
    name: z.string().min(2),
    nameEn: z.string().optional(),
    nationalId: z.string().optional(),
    jobTitle: z.string().optional(),
    department: z.string().optional(),
    hireDate: z.string().optional(),
    salary: z.number().default(0),
    phone: z.string().optional(),
    email: z.string().optional(),
  })).mutation(async ({ input }) => {
    await qExec(
      "INSERT INTO employees (tenant_id,employee_no,name,name_en,national_id,job_title,department,hire_date,salary,phone,email) VALUES (1,?,?,?,?,?,?,?,?,?,?)",
      [input.employeeNo, input.name, input.nameEn||null, input.nationalId||null, input.jobTitle||null, input.department||null, input.hireDate||null, input.salary, input.phone||null, input.email||null]
    );
    return { success: true };
  }),

  getStats: protectedProcedure.query(async () => {
    const r = await q<{ total: number; active: number; total_payroll: number; departments: number }>(
      "SELECT COUNT(*) as total, SUM(CASE WHEN status='active' THEN 1 ELSE 0 END) as active, SUM(salary) as total_payroll, COUNT(DISTINCT department) as departments FROM employees"
    );
    const l = await q<{ pending_leaves: number }>("SELECT COUNT(*) as pending_leaves FROM leave_requests WHERE status='pending'");
    return { ...(r[0] ?? {}), pending_leaves: l[0]?.pending_leaves ?? 0 };
  }),

  listLeaves: protectedProcedure.input(z.object({
    status: z.string().optional(),
    employeeId: z.number().optional(),
  })).query(async ({ input }) => {
    let s = "SELECT l.*, e.name as employee_name, e.department FROM leave_requests l LEFT JOIN employees e ON e.id=l.employee_id WHERE 1=1";
    const p: (string | number | null)[] = [];
    if (input.status) { s += " AND l.status=?"; p.push(input.status); }
    if (input.employeeId) { s += " AND l.employee_id=?"; p.push(input.employeeId); }
    s += " ORDER BY l.created_at DESC LIMIT 50";
    return q(s, p);
  }),

  createLeave: protectedProcedure.input(z.object({
    employeeId: z.number(),
    type: z.string().default("annual"),
    startDate: z.string(),
    endDate: z.string(),
    days: z.number().min(1),
    reason: z.string().optional(),
  })).mutation(async ({ input }) => {
    await qExec(
      "INSERT INTO leave_requests (tenant_id,employee_id,type,start_date,end_date,days,reason) VALUES (1,?,?,?,?,?,?)",
      [input.employeeId, input.type, input.startDate, input.endDate, input.days, input.reason||null]
    );
    return { success: true };
  }),

  approveLeave: protectedProcedure.input(z.object({
    id: z.number(),
    action: z.enum(["approve", "reject"]),
  })).mutation(async ({ input }) => {
    const status = input.action === "approve" ? "approved" : "rejected";
    await qExec("UPDATE leave_requests SET status=? WHERE id=?", [status, input.id]);
    return { success: true };
  }),

  listAttendance: protectedProcedure.input(z.object({
    date: z.string().optional(),
    employeeId: z.number().optional(),
  })).query(async ({ input }) => {
    let s = "SELECT a.*, e.name as employee_name, e.department FROM attendance_records a LEFT JOIN employees e ON e.id=a.employee_id WHERE 1=1";
    const p: (string | number | null)[] = [];
    if (input.date) { s += " AND a.date=?"; p.push(input.date); }
    if (input.employeeId) { s += " AND a.employee_id=?"; p.push(input.employeeId); }
    s += " ORDER BY a.date DESC, e.name LIMIT 100";
    return q(s, p);
  }),

  recordAttendance: protectedProcedure.input(z.object({
    employeeId: z.number(),
    date: z.string(),
    checkIn: z.string().optional(),
    checkOut: z.string().optional(),
    status: z.string().default("present"),
    notes: z.string().optional(),
  })).mutation(async ({ input }) => {
    await qExec(
      "INSERT INTO attendance_records (tenant_id,employee_id,date,check_in,check_out,status,notes) VALUES (1,?,?,?,?,?,?) ON DUPLICATE KEY UPDATE check_in=VALUES(check_in),check_out=VALUES(check_out),status=VALUES(status)",
      [input.employeeId, input.date, input.checkIn||null, input.checkOut||null, input.status, input.notes||null]
    );
    return { success: true };
  }),
});
