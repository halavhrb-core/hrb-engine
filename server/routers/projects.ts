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

export const projectsRouter = router({
  list: protectedProcedure.input(z.object({
    status: z.string().optional(),
    search: z.string().optional(),
  })).query(async ({ input }) => {
    let s = "SELECT * FROM projects WHERE 1=1";
    const p: (string | number | null)[] = [];
    if (input.status) { s += " AND status=?"; p.push(input.status); }
    if (input.search) { s += " AND name LIKE ?"; p.push(`%${input.search}%`); }
    s += " ORDER BY created_at DESC LIMIT 50";
    return q(s, p);
  }),

  create: protectedProcedure.input(z.object({
    name: z.string().min(2),
    code: z.string().optional(),
    contractValue: z.number().default(0),
    startDate: z.string().optional(),
    endDate: z.string().optional(),
    description: z.string().optional(),
  })).mutation(async ({ input }) => {
    await qExec(
      "INSERT INTO projects (tenant_id,name,code,contract_value,start_date,end_date,description) VALUES (1,?,?,?,?,?,?)",
      [input.name, input.code||null, input.contractValue, input.startDate||null, input.endDate||null, input.description||null]
    );
    return { success: true };
  }),

  updateProgress: protectedProcedure.input(z.object({
    id: z.number(),
    progress: z.number().min(0).max(100),
    status: z.string().optional(),
  })).mutation(async ({ input }) => {
    const db = await getDb();
    if (db) await db.execute(sql.raw(`UPDATE projects SET progress=${input.progress}${input.status ? `, status='${input.status}'` : ''} WHERE id=${input.id}`));
    return { success: true };
  }),

  listTasks: protectedProcedure.input(z.object({
    projectId: z.number(),
    status: z.string().optional(),
  })).query(async ({ input }) => {
    let s = "SELECT t.*, e.name as assignee_name FROM project_tasks t LEFT JOIN employees e ON e.id=t.assigned_to WHERE t.project_id=?";
    const p: (string | number | null)[] = [input.projectId];
    if (input.status) { s += " AND t.status=?"; p.push(input.status); }
    s += " ORDER BY t.due_date ASC LIMIT 100";
    return q(s, p);
  }),

  createTask: protectedProcedure.input(z.object({
    projectId: z.number(),
    title: z.string().min(2),
    description: z.string().optional(),
    assignedTo: z.number().optional(),
    status: z.string().default("todo"),
    priority: z.string().default("medium"),
    dueDate: z.string().optional(),
  })).mutation(async ({ input }) => {
    await qExec(
      "INSERT INTO project_tasks (project_id,tenant_id,title,description,assigned_to,status,priority,due_date) VALUES (?,1,?,?,?,?,?,?)",
      [input.projectId, input.title, input.description||null, input.assignedTo||null, input.status, input.priority, input.dueDate||null]
    );
    return { success: true };
  }),

  getStats: protectedProcedure.query(async () => {
    const r = await q<{ total: number; active: number; completed: number; total_value: number; avg_progress: number }>(
      "SELECT COUNT(*) as total, SUM(CASE WHEN status='active' THEN 1 ELSE 0 END) as active, SUM(CASE WHEN status='completed' THEN 1 ELSE 0 END) as completed, SUM(contract_value) as total_value, AVG(progress) as avg_progress FROM projects"
    );
    return r[0] ?? {};
  }),
});
