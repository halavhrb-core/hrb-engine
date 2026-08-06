/**
 * HRB API Keys Router
 * - مفاتيح HRB الداخلية: hash فقط (SHA-256)
 * - مفاتيح المزودين: AES-256-GCM مشفرة على الخادم
 * - عرض المفتاح مرة واحدة فقط بعد الإنشاء
 * - بعد ذلك: آخر 4 أحرف فقط
 * - audit log لكل عملية
 */

import { z } from 'zod';
import { router, protectedProcedure } from '../_core/trpc';
import { createHash, createCipheriv, createDecipheriv, randomBytes } from 'crypto';
import { generateCorrelationId } from '../_core/errorHandler';

// ── Crypto helpers ─────────────────────────────────────────────────────────
const ENCRYPTION_KEY_HEX = process.env.HRB_ENCRYPTION_KEY ?? '0'.repeat(64); // 32 bytes hex
const ENCRYPTION_KEY = Buffer.from(ENCRYPTION_KEY_HEX.substring(0, 64), 'hex');

function encryptAES256GCM(plaintext: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', ENCRYPTION_KEY, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString('hex')}:${tag.toString('hex')}:${encrypted.toString('hex')}`;
}

function decryptAES256GCM(ciphertext: string): string {
  const [ivHex, tagHex, encHex] = ciphertext.split(':');
  const iv = Buffer.from(ivHex, 'hex');
  const tag = Buffer.from(tagHex, 'hex');
  const encrypted = Buffer.from(encHex, 'hex');
  const decipher = createDecipheriv('aes-256-gcm', ENCRYPTION_KEY, iv);
  decipher.setAuthTag(tag);
  return decipher.update(encrypted).toString('utf8') + decipher.final('utf8');
}

function hashKey(key: string): string {
  return createHash('sha256').update(key).digest('hex');
}

function generateApiKey(prefix: string = 'hrb'): string {
  return `${prefix}_${randomBytes(24).toString('base64url')}`;
}

// ── In-memory store (يُستبدل بـ PostgreSQL) ───────────────────────────────
interface StoredKey {
  id: string;
  tenant_id: string;
  name: string;
  provider: string;
  environment: 'production' | 'staging' | 'development';
  scopes: string[];
  rate_limit: number;
  key_hash: string;
  key_hint: string; // آخر 4 أحرف
  encrypted_key?: string; // للمزودين الخارجيين
  is_active: boolean;
  expires_at?: number;
  last_used_at?: number;
  created_at: number;
  created_by: string;
  rotation_count: number;
}

interface AuditEntry {
  id: string;
  key_id: string;
  action: string;
  actor: string;
  tenant_id: string;
  timestamp: number;
}

const keyStore = new Map<string, StoredKey>();
const auditLog: AuditEntry[] = [];

function addAudit(keyId: string, action: string, actor: string, tenantId: string) {
  auditLog.push({ id: randomBytes(8).toString('hex'), key_id: keyId, action, actor, tenant_id: tenantId, timestamp: Date.now() });
  if (auditLog.length > 1000) auditLog.splice(0, 100);
}

export const apiKeysRouter = router({
  // إنشاء مفتاح جديد — يُعرض مرة واحدة فقط
  create: protectedProcedure
    .input(z.object({
      name: z.string().min(1).max(128),
      provider: z.string().default('hrb-internal'),
      environment: z.enum(['production', 'staging', 'development']).default('production'),
      scopes: z.array(z.string()).default(['read']),
      rate_limit: z.number().int().min(1).max(10000).default(1000),
      expires_days: z.number().int().min(1).max(3650).optional(),
      external_key: z.string().optional(), // مفتاح مزود خارجي
    }))
    .mutation(({ input, ctx }) => {
      const tenantId = (ctx.user as Record<string, unknown>)?.tenantId as string ?? 'default';
      const actor = String(ctx.user?.id ?? 'unknown');

      const rawKey = input.external_key ?? generateApiKey();
      const keyId = randomBytes(8).toString('hex');
      const keyHint = rawKey.slice(-4);
      const keyHash = hashKey(rawKey);
      const encryptedKey = input.external_key ? encryptAES256GCM(input.external_key) : undefined;

      const stored: StoredKey = {
        id: keyId,
        tenant_id: tenantId,
        name: input.name,
        provider: input.provider,
        environment: input.environment,
        scopes: input.scopes,
        rate_limit: input.rate_limit,
        key_hash: keyHash,
        key_hint: keyHint,
        encrypted_key: encryptedKey,
        is_active: true,
        expires_at: input.expires_days ? Date.now() + input.expires_days * 86400000 : undefined,
        created_at: Date.now(),
        created_by: actor,
        rotation_count: 0,
      };

      keyStore.set(keyId, stored);
      addAudit(keyId, 'CREATE', actor, tenantId);

      return {
        id: keyId,
        name: input.name,
        // المفتاح الخام يُعرض مرة واحدة فقط
        raw_key: input.external_key ? undefined : rawKey,
        key_hint: keyHint,
        environment: input.environment,
        scopes: input.scopes,
        expires_at: stored.expires_at,
        created_at: stored.created_at,
        warning: 'احفظ هذا المفتاح الآن — لن يُعرض مرة أخرى.',
      };
    }),

  // قائمة المفاتيح (بدون المفتاح الخام)
  list: protectedProcedure.query(({ ctx }) => {
    const tenantId = (ctx.user as Record<string, unknown>)?.tenantId as string ?? 'default';
    const now = Date.now();
    return Array.from(keyStore.values())
      .filter(k => k.tenant_id === tenantId)
      .map(k => ({
        id: k.id,
        name: k.name,
        provider: k.provider,
        environment: k.environment,
        scopes: k.scopes,
        key_hint: k.key_hint,
        is_active: k.is_active && (!k.expires_at || k.expires_at > now),
        is_expired: k.expires_at ? k.expires_at <= now : false,
        last_used_at: k.last_used_at,
        expires_at: k.expires_at,
        created_at: k.created_at,
        rotation_count: k.rotation_count,
      }));
  }),

  // تعطيل مفتاح
  disable: protectedProcedure
    .input(z.object({ id: z.string() }))
    .mutation(({ input, ctx }) => {
      const tenantId = (ctx.user as Record<string, unknown>)?.tenantId as string ?? 'default';
      const key = keyStore.get(input.id);
      if (!key || key.tenant_id !== tenantId) throw new Error('NOT_FOUND');
      key.is_active = false;
      addAudit(input.id, 'DISABLE', String(ctx.user?.id), tenantId);
      return { ok: true };
    }),

  // تدوير مفتاح (rotation)
  rotate: protectedProcedure
    .input(z.object({ id: z.string() }))
    .mutation(({ input, ctx }) => {
      const tenantId = (ctx.user as Record<string, unknown>)?.tenantId as string ?? 'default';
      const key = keyStore.get(input.id);
      if (!key || key.tenant_id !== tenantId) throw new Error('NOT_FOUND');

      const newRawKey = generateApiKey();
      key.key_hash = hashKey(newRawKey);
      key.key_hint = newRawKey.slice(-4);
      key.rotation_count++;
      key.is_active = true;
      addAudit(input.id, 'ROTATE', String(ctx.user?.id), tenantId);

      return {
        id: input.id,
        raw_key: newRawKey,
        key_hint: key.key_hint,
        rotation_count: key.rotation_count,
        warning: 'احفظ هذا المفتاح الآن — لن يُعرض مرة أخرى.',
      };
    }),

  // اختبار مفتاح خارجي (بدون كشف المفتاح)
  test: protectedProcedure
    .input(z.object({ id: z.string() }))
    .mutation(async ({ input, ctx }) => {
      const tenantId = (ctx.user as Record<string, unknown>)?.tenantId as string ?? 'default';
      const key = keyStore.get(input.id);
      if (!key || key.tenant_id !== tenantId) throw new Error('NOT_FOUND');
      if (!key.encrypted_key) return { ok: true, message: 'مفتاح HRB داخلي — لا يحتاج اختبار اتصال.' };

      try {
        const rawKey = decryptAES256GCM(key.encrypted_key);
        // اختبار OpenAI/DeepSeek بطلب بسيط
        const res = await fetch('https://api.openai.com/v1/models', {
          headers: { 'Authorization': `Bearer ${rawKey}` },
        });
        key.last_used_at = Date.now();
        addAudit(input.id, 'TEST', String(ctx.user?.id), tenantId);
        if (res.ok) return { ok: true, message: 'الاتصال ناجح.' };
        return { ok: false, message: `فشل الاتصال [${res.status}]` };
      } catch {
        return { ok: false, message: 'تعذر الاتصال بالمزود.' };
      }
    }),

  // سجل التدقيق
  auditLog: protectedProcedure
    .input(z.object({ key_id: z.string().optional() }))
    .query(({ input, ctx }) => {
      const tenantId = (ctx.user as Record<string, unknown>)?.tenantId as string ?? 'default';
      return auditLog
        .filter(e => e.tenant_id === tenantId && (!input.key_id || e.key_id === input.key_id))
        .slice(-50)
        .reverse();
    }),
});
