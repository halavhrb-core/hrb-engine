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

export const appModulesRouter = router({
  list: protectedProcedure.query(async () => {
    return q("SELECT * FROM app_modules ORDER BY is_core DESC, name ASC");
  }),

  updateStatus: protectedProcedure.input(z.object({
    id: z.number(),
    status: z.enum(["active", "inactive", "maintenance"]),
  })).mutation(async ({ input }) => {
    const db = await getDb();
    if (db) await db.execute(sql.raw(`UPDATE app_modules SET status='${input.status}', last_updated_at=NOW() WHERE id=${input.id}`));
    return { success: true };
  }),

  getStats: protectedProcedure.query(async () => {
    const r = await q<{ total: number; active: number; core_modules: number; total_activations: number }>(
      "SELECT COUNT(*) as total, SUM(CASE WHEN status='active' THEN 1 ELSE 0 END) as active, SUM(CASE WHEN is_core=1 THEN 1 ELSE 0 END) as core_modules, SUM(active_tenants) as total_activations FROM app_modules"
    );
    return r[0] ?? {};
  }),
});
