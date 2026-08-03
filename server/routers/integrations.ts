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

export const integrationsRouter = router({
  list: protectedProcedure.query(async () => {
    return q("SELECT * FROM integration_registry ORDER BY category, name");
  }),

  updateStatus: protectedProcedure.input(z.object({
    id: z.number(),
    status: z.string(),
  })).mutation(async ({ input }) => {
    const db = await getDb();
    if (db) await db.execute(sql.raw(`UPDATE integration_registry SET status='${input.status}', last_checked_at=NOW() WHERE id=${input.id}`));
    return { success: true };
  }),

  listApiKeys: protectedProcedure.query(async () => {
    return q("SELECT id,name,key_prefix,scopes,rate_limit,last_used_at,expires_at,is_active,created_at FROM api_keys WHERE tenant_id=1 ORDER BY created_at DESC");
  }),

  createApiKey: protectedProcedure.input(z.object({
    name: z.string().min(2),
    scopes: z.array(z.string()).default([]),
    rateLimit: z.number().default(1000),
    expiresAt: z.string().optional(),
  })).mutation(async ({ input }) => {
    const rawKey = `hrb_${Date.now()}_${Math.random().toString(36).slice(2)}`;
    const prefix = rawKey.slice(0, 12);
    const hash = Buffer.from(rawKey).toString("base64");
    const scopesJson = JSON.stringify(input.scopes).replace(/'/g, "''");
    await qExec(
      `INSERT INTO api_keys (tenant_id,name,key_hash,key_prefix,scopes,rate_limit,expires_at) VALUES (1,'${input.name.replace(/'/g,"''")}','${hash}','${prefix}','${scopesJson}',${input.rateLimit},${input.expiresAt ? `'${input.expiresAt}'` : 'NULL'})`
    );
    return { success: true, key: rawKey, prefix };
  }),

  revokeApiKey: protectedProcedure.input(z.object({ id: z.number() })).mutation(async ({ input }) => {
    const db = await getDb();
    if (db) await db.execute(sql.raw(`UPDATE api_keys SET is_active=0 WHERE id=${input.id}`));
    return { success: true };
  }),

  getStats: protectedProcedure.query(async () => {
    const ir = await q<{ total: number; active: number; not_configured: number }>(
      "SELECT COUNT(*) as total, SUM(CASE WHEN status='ACTIVE' THEN 1 ELSE 0 END) as active, SUM(CASE WHEN status='NOT_CONFIGURED' THEN 1 ELSE 0 END) as not_configured FROM integration_registry WHERE tenant_id=1"
    );
    const ak = await q<{ total_keys: number; active_keys: number }>(
      "SELECT COUNT(*) as total_keys, SUM(CASE WHEN is_active=1 THEN 1 ELSE 0 END) as active_keys FROM api_keys WHERE tenant_id=1"
    );
    return { ...(ir[0] ?? {}), ...(ak[0] ?? {}) };
  }),
});
