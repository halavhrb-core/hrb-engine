/**
 * Microsoft OAuth/OIDC Configuration Router
 * يدير إعدادات تسجيل الدخول عبر Microsoft Azure AD
 * لا يحفظ client_secret في DB — يُخزن في متغيرات البيئة فقط
 */
import { z } from "zod";
import { sql } from "drizzle-orm";
import { protectedProcedure, publicProcedure, router } from "../_core/trpc";
import { getDb } from "../db";

async function q<T = Record<string, unknown>>(query: string, params: (string | number | null | boolean)[] = []): Promise<T[]> {
  const db = await getDb();
  if (!db) return [];
  let i = 0;
  const raw = query.replace(/\?/g, () => {
    const val = params[i++];
    if (val === null || val === undefined) return 'NULL';
    if (typeof val === 'boolean') return val ? '1' : '0';
    if (typeof val === 'string') return `'${val.replace(/'/g, "''")}'`;
    return String(val);
  });
  const result = await db.execute(sql.raw(raw)) as unknown as [T[], unknown];
  return result[0] ?? [];
}

async function qExec(query: string, params: (string | number | null | boolean)[] = []): Promise<void> {
  const db = await getDb();
  if (!db) return;
  let i = 0;
  const raw = query.replace(/\?/g, () => {
    const val = params[i++];
    if (val === null || val === undefined) return 'NULL';
    if (typeof val === 'boolean') return val ? '1' : '0';
    if (typeof val === 'string') return `'${val.replace(/'/g, "''")}'`;
    return String(val);
  });
  await db.execute(sql.raw(raw));
}

export const msOAuthRouter = router({
  // جلب إعدادات Microsoft OAuth (بدون secret)
  getConfig: protectedProcedure.query(async () => {
    const [config] = await q<{
      id: number; client_id: string; tenant_azure_id: string;
      redirect_uri: string; scopes: string; is_enabled: boolean;
      allow_personal_accounts: boolean; allow_org_accounts: boolean;
    }>(
      `SELECT id, client_id, tenant_azure_id, redirect_uri, scopes, is_enabled,
       allow_personal_accounts, allow_org_accounts
       FROM oauth_providers WHERE tenant_id=1 AND provider='microsoft' LIMIT 1`
    );
    // إرجاع client_id مخفي جزئياً
    if (config?.client_id) {
      config.client_id = config.client_id.substring(0, 8) + '****' + config.client_id.slice(-4);
    }
    return config ?? null;
  }),

  // حفظ إعدادات Microsoft OAuth
  saveConfig: protectedProcedure.input(z.object({
    client_id: z.string().min(10).max(500),
    tenant_azure_id: z.string().min(10).max(500),
    redirect_uri: z.string().url(),
    scopes: z.string().default('openid profile email User.Read'),
    allow_personal_accounts: z.boolean().default(false),
    allow_org_accounts: z.boolean().default(true),
  })).mutation(async ({ input }) => {
    // التحقق من صحة Client ID (UUID format)
    const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    if (!uuidRegex.test(input.client_id)) {
      throw new Error('Client ID يجب أن يكون بصيغة UUID صحيحة');
    }
    await qExec(
      `INSERT INTO oauth_providers (tenant_id, provider, client_id, tenant_azure_id, redirect_uri, scopes, allow_personal_accounts, allow_org_accounts)
       VALUES (1,'microsoft',?,?,?,?,?,?)
       ON DUPLICATE KEY UPDATE client_id=VALUES(client_id), tenant_azure_id=VALUES(tenant_azure_id),
       redirect_uri=VALUES(redirect_uri), scopes=VALUES(scopes),
       allow_personal_accounts=VALUES(allow_personal_accounts), allow_org_accounts=VALUES(allow_org_accounts)`,
      [input.client_id, input.tenant_azure_id, input.redirect_uri, input.scopes,
       input.allow_personal_accounts, input.allow_org_accounts]
    );
    return { success: true, message: 'تم حفظ إعدادات Microsoft OAuth' };
  }),

  // تفعيل/تعطيل Microsoft OAuth
  toggleEnabled: protectedProcedure.input(z.object({
    enabled: z.boolean(),
  })).mutation(async ({ input }) => {
    await qExec(
      `UPDATE oauth_providers SET is_enabled=? WHERE tenant_id=1 AND provider='microsoft'`,
      [input.enabled]
    );
    return { success: true };
  }),

  // الحصول على رابط تسجيل الدخول (PKCE flow)
  getLoginUrl: publicProcedure.input(z.object({
    redirect_uri: z.string().url().optional(),
    account_type: z.enum(['personal', 'org', 'any']).default('any'),
  })).query(async ({ input }) => {
    const [config] = await q<{ client_id: string; tenant_azure_id: string; scopes: string; is_enabled: boolean }>(
      `SELECT client_id, tenant_azure_id, scopes, is_enabled FROM oauth_providers WHERE tenant_id=1 AND provider='microsoft' LIMIT 1`
    );
    if (!config?.is_enabled) {
      return { url: null, enabled: false, message: 'تسجيل الدخول عبر Microsoft غير مفعّل' };
    }
    // بناء رابط PKCE
    const tenantId = input.account_type === 'personal' ? 'consumers'
      : input.account_type === 'org' ? config.tenant_azure_id
      : 'common';
    const params = new URLSearchParams({
      client_id: config.client_id,
      response_type: 'code',
      redirect_uri: input.redirect_uri || `${process.env.OAUTH_SERVER_URL || ''}/api/auth/microsoft/callback`,
      scope: config.scopes || 'openid profile email',
      response_mode: 'query',
      code_challenge_method: 'S256',
    });
    const url = `https://login.microsoftonline.com/${tenantId}/oauth2/v2.0/authorize?${params.toString()}`;
    return { url, enabled: true, tenant_id: tenantId };
  }),

  // فحص حالة OAuth
  status: protectedProcedure.query(async () => {
    const [config] = await q<{ is_enabled: boolean; client_id: string; tenant_azure_id: string }>(
      `SELECT is_enabled, client_id, tenant_azure_id FROM oauth_providers WHERE tenant_id=1 AND provider='microsoft' LIMIT 1`
    );
    return {
      configured: !!(config?.client_id),
      enabled: config?.is_enabled ?? false,
      has_client_id: !!(config?.client_id),
      has_tenant_id: !!(config?.tenant_azure_id),
      // لا نكشف القيم الكاملة
    };
  }),
});
