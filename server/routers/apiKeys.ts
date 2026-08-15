/**
 * HRB API keys.
 *
 * Persisted in PostgreSQL, not in process memory. The previous implementation held
 * every key in a `Map` and every audit entry in an array, with its own comment
 * saying "In-memory store (يُستبدل بـ PostgreSQL)". That replacement is this file,
 * and it fixes four failures that were not cosmetic:
 *
 *   * keys vanished on restart and were never shared between instances, so a key
 *     issued by one instance did not exist on another;
 *   * `rotate` changed the hash in memory only — the caller was handed a new key
 *     the server then forgot, leaving the caller holding a key nothing accepts;
 *   * `disable` revoked a key on one instance while the others kept honouring it,
 *     so revoking a leaked key did not revoke it;
 *   * the audit array was spliced at 1000 entries — an audit log that erases its
 *     own oldest evidence, which PDPL accountability does not permit.
 *
 * Two properties are preserved deliberately:
 *   * HRB's own keys are stored as a SHA-256 hash and shown exactly once. A
 *     database disclosure therefore yields no usable credential.
 *   * Third-party provider secrets are AES-256-GCM encrypted, because those have to
 *     be replayable to call the provider. Encryption refuses to run on the
 *     all-zero development key, so a misconfigured server fails closed instead of
 *     writing secrets under a key everyone knows.
 *
 * Every mutation writes to audit_trail, which is append-only and carries a hash
 * chain, rather than to an array that trims itself.
 */

import { z } from 'zod';
import { TRPCError } from '@trpc/server';
import { sql } from 'drizzle-orm';
import { router, protectedProcedure } from '../_core/trpc';
import { resolveTenantId } from '../_core/tenant';
import { getDb } from '../db';
import { createHash, createCipheriv, createDecipheriv, randomBytes, timingSafeEqual } from 'crypto';

// ── Crypto ─────────────────────────────────────────────────────────────────
const ENCRYPTION_KEY_HEX = process.env.HRB_ENCRYPTION_KEY ?? '';

/**
 * Returns the encryption key, or refuses.
 *
 * The previous default was `'0'.repeat(64)` — a publicly known all-zero key. Any
 * provider secret written under it was decryptable by anyone holding the database,
 * while the screen reported the secret as safely encrypted. Refusing is the only
 * honest behaviour: a caller learns the server is not configured instead of being
 * told a false thing about their credential.
 */
function encryptionKey(): Buffer {
  if (!/^[0-9a-fA-F]{64}$/.test(ENCRYPTION_KEY_HEX)) {
    throw new TRPCError({
      code: 'PRECONDITION_FAILED',
      message: 'مفتاح التشفير HRB_ENCRYPTION_KEY غير مهيأ على الخادم (يلزم 64 محرفاً ست عشرياً)',
    });
  }
  return Buffer.from(ENCRYPTION_KEY_HEX, 'hex');
}

function encryptAES256GCM(plaintext: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', encryptionKey(), iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString('hex')}:${tag.toString('hex')}:${encrypted.toString('hex')}`;
}

function decryptAES256GCM(ciphertext: string): string {
  const [ivHex, tagHex, encHex] = ciphertext.split(':');
  const decipher = createDecipheriv('aes-256-gcm', encryptionKey(), Buffer.from(ivHex, 'hex'));
  decipher.setAuthTag(Buffer.from(tagHex, 'hex'));
  return decipher.update(Buffer.from(encHex, 'hex')).toString('utf8') + decipher.final('utf8');
}

function hashKey(key: string): string {
  return createHash('sha256').update(key).digest('hex');
}

function generateApiKey(prefix = 'hrb'): string {
  return `${prefix}_${randomBytes(24).toString('base64url')}`;
}

// ── Database access ────────────────────────────────────────────────────────
async function rows<T = Record<string, unknown>>(statement: ReturnType<typeof sql>): Promise<T[]> {
  const db = await getDb();
  if (!db) {
    throw new TRPCError({ code: 'SERVICE_UNAVAILABLE', message: 'قاعدة البيانات غير متاحة' });
  }
  const result = await db.execute(statement);
  return (result.rows ?? []) as unknown as T[];
}

/**
 * Appends to audit_trail.
 *
 * Recorded per tenant with the acting user, so a key's history survives restarts
 * and cannot be trimmed away.
 */
async function audit(
  tenantId: string,
  actorId: string,
  action: string,
  keyId: number,
  detail?: Record<string, unknown>,
): Promise<void> {
  await rows(sql`
    INSERT INTO audit_trail (tenant_id, actor_id, action, entity_type, entity_id, new_value)
    VALUES (${tenantId}, ${actorId}, ${action}, 'api_key', ${String(keyId)},
            ${detail ? JSON.stringify(detail) : null}::jsonb)`);
}

interface KeyRow {
  id: number;
  tenant_id: string;
  name: string;
  provider: string;
  environment: string;
  scopes: unknown;
  key_hash: string;
  key_prefix: string;
  key_hint: string;
  encrypted_key: string | null;
  rate_limit: number;
  is_active: boolean;
  rotation_count: number;
  expires_at: string | null;
  last_used_at: string | null;
  created_at: string;
}

function normalizeScopes(value: unknown): string[] {
  if (Array.isArray(value)) return value.filter((scope): scope is string => typeof scope === 'string');
  if (typeof value !== 'string') return [];
  try {
    const parsed = JSON.parse(value);
    if (Array.isArray(parsed)) return parsed.filter((scope): scope is string => typeof scope === 'string');
  } catch {
    // Legacy text rows are accepted during migration and normalized on read.
  }
  return value.split(',').map(scope => scope.trim()).filter(Boolean);
}

/**
 * Loads one key belonging to the caller's tenant.
 *
 * The tenant predicate is in the query rather than checked after loading: a query
 * that can return another tenant's row is one refactor away from returning it.
 */
async function ownedKey(id: number, tenantId: string): Promise<KeyRow> {
  const [row] = await rows<KeyRow>(
    sql`SELECT * FROM api_keys WHERE id = ${id} AND tenant_id = ${tenantId}`,
  );
  if (!row) {
    throw new TRPCError({ code: 'NOT_FOUND', message: 'المفتاح غير موجود' });
  }
  return row;
}

function presentKey(k: KeyRow) {
  const expiresAt = k.expires_at ? new Date(k.expires_at).getTime() : undefined;
  const now = Date.now();
  return {
    id: String(k.id),
    name: k.name,
    provider: k.provider,
    environment: k.environment,
    // Stored as text so a scope list needs no join; parsed back for the caller.
    scopes: normalizeScopes(k.scopes),
    key_hint: k.key_hint,
    rate_limit: k.rate_limit,
    is_active: k.is_active && (!expiresAt || expiresAt > now),
    is_expired: expiresAt ? expiresAt <= now : false,
    last_used_at: k.last_used_at ? new Date(k.last_used_at).getTime() : undefined,
    expires_at: expiresAt,
    created_at: new Date(k.created_at).getTime(),
    rotation_count: k.rotation_count,
    // key_hash and encrypted_key are never returned: the first would let a caller
    // recognise a key it should not hold, the second is the credential itself.
  };
}

export const apiKeysRouter = router({
  /** Issues a key. The raw value is returned once and never stored recoverably. */
  create: protectedProcedure
    .input(z.object({
      name: z.string().min(1).max(128),
      provider: z.string().max(64).default('hrb-internal'),
      environment: z.enum(['production', 'staging', 'development']).default('production'),
      scopes: z.array(z.string().max(64)).default(['read']),
      rate_limit: z.number().int().min(1).max(10000).default(1000),
      expires_days: z.number().int().min(1).max(3650).optional(),
      external_key: z.string().max(512).optional(),
    }))
    .mutation(async ({ input, ctx }) => {
      const tenantId = resolveTenantId(ctx.user as never);
      const actor = String(ctx.user?.id ?? 'unknown');

      const rawKey = input.external_key ?? generateApiKey();
      const keyHint = rawKey.slice(-4);
      const keyPrefix = rawKey.slice(0, 12);
      const keyHash = hashKey(rawKey);
      // Encrypted before the insert, so a server without HRB_ENCRYPTION_KEY fails
      // before a row exists rather than leaving a key row with no usable secret.
      const encryptedKey = input.external_key ? encryptAES256GCM(input.external_key) : null;
      const expiresAt = input.expires_days
        ? new Date(Date.now() + input.expires_days * 86_400_000).toISOString()
        : null;

      const [row] = await rows<{ id: number; created_at: string }>(sql`
        INSERT INTO api_keys
          (tenant_id, name, provider, environment, scopes, key_hash, key_prefix, key_hint,
           encrypted_key, rate_limit, is_active, expires_at, created_by, rotation_count)
        VALUES (${tenantId}, ${input.name}, ${input.provider}, ${input.environment},
                ${JSON.stringify(input.scopes)}::jsonb, ${keyHash}, ${keyPrefix}, ${keyHint}, ${encryptedKey},
                ${input.rate_limit}, true, ${expiresAt}, ${actor}, 0)
        RETURNING id, created_at`);

      await audit(tenantId, actor, 'API_KEY_CREATE', row.id, {
        name: input.name,
        provider: input.provider,
        environment: input.environment,
        scopes: input.scopes,
      });

      return {
        id: String(row.id),
        name: input.name,
        // Shown once. An externally supplied key is not echoed back.
        raw_key: input.external_key ? undefined : rawKey,
        key_hint: keyHint,
        environment: input.environment,
        scopes: input.scopes,
        expires_at: expiresAt ? new Date(expiresAt).getTime() : undefined,
        created_at: new Date(row.created_at).getTime(),
        warning: 'احفظ هذا المفتاح الآن — لن يُعرض مرة أخرى.',
      };
    }),

  /** The caller's keys. Never returns a hash or a stored secret. */
  list: protectedProcedure.query(async ({ ctx }) => {
    const tenantId = resolveTenantId(ctx.user as never);
    const found = await rows<KeyRow>(
      sql`SELECT * FROM api_keys WHERE tenant_id = ${tenantId} ORDER BY created_at DESC`,
    );
    return found.map(presentKey);
  }),

  /** Revokes a key for every instance, because the state is in the database. */
  disable: protectedProcedure
    .input(z.object({ id: z.string() }))
    .mutation(async ({ input, ctx }) => {
      const tenantId = resolveTenantId(ctx.user as never);
      const key = await ownedKey(Number(input.id), tenantId);

      await rows(sql`
        UPDATE api_keys SET is_active = false
        WHERE id = ${key.id} AND tenant_id = ${tenantId}`);
      await audit(tenantId, String(ctx.user?.id), 'API_KEY_DISABLE', key.id, { name: key.name });

      return { ok: true };
    }),

  /** Replaces the secret. The new hash is committed before the key is returned. */
  rotate: protectedProcedure
    .input(z.object({ id: z.string() }))
    .mutation(async ({ input, ctx }) => {
      const tenantId = resolveTenantId(ctx.user as never);
      const key = await ownedKey(Number(input.id), tenantId);

      const newRawKey = generateApiKey();
      const [updated] = await rows<{ rotation_count: number }>(sql`
        UPDATE api_keys
        SET key_hash = ${hashKey(newRawKey)},
            key_prefix = ${newRawKey.slice(0, 12)},
            key_hint = ${newRawKey.slice(-4)},
            rotation_count = rotation_count + 1,
            is_active = true
        WHERE id = ${key.id} AND tenant_id = ${tenantId}
        RETURNING rotation_count`);

      await audit(tenantId, String(ctx.user?.id), 'API_KEY_ROTATE', key.id, {
        name: key.name,
        rotation_count: updated.rotation_count,
      });

      return {
        id: input.id,
        raw_key: newRawKey,
        key_hint: newRawKey.slice(-4),
        rotation_count: updated.rotation_count,
        warning: 'احفظ هذا المفتاح الآن — لن يُعرض مرة أخرى.',
      };
    }),

  /** Calls the provider with the stored secret to prove it still works. */
  test: protectedProcedure
    .input(z.object({ id: z.string() }))
    .mutation(async ({ input, ctx }) => {
      const tenantId = resolveTenantId(ctx.user as never);
      const key = await ownedKey(Number(input.id), tenantId);

      if (!key.encrypted_key) {
        return { ok: true, message: 'مفتاح HRB داخلي — لا يحتاج اختبار اتصال.' };
      }

      try {
        const rawKey = decryptAES256GCM(key.encrypted_key);
        const endpoint = key.provider === 'anthropic'
          ? 'https://api.anthropic.com/v1/models'
          : 'https://api.openai.com/v1/models';
        const res = await fetch(endpoint, {
          headers: key.provider === 'anthropic'
            ? { 'x-api-key': rawKey, 'anthropic-version': '2023-06-01' }
            : { Authorization: `Bearer ${rawKey}` },
          signal: AbortSignal.timeout(15_000),
        });

        await rows(sql`
          UPDATE api_keys SET last_used_at = NOW()
          WHERE id = ${key.id} AND tenant_id = ${tenantId}`);
        await audit(tenantId, String(ctx.user?.id), 'API_KEY_TEST', key.id, {
          provider: key.provider,
          http_status: res.status,
        });

        // The provider's body is not surfaced: an error body can echo the key.
        return res.ok
          ? { ok: true, message: 'الاتصال ناجح.' }
          : { ok: false, message: `فشل الاتصال [${res.status}]` };
      } catch (error) {
        if (error instanceof TRPCError) throw error;
        return { ok: false, message: 'تعذر الاتصال بالمزود.' };
      }
    }),

  /** Audit history for the caller's keys, read from audit_trail. */
  auditLog: protectedProcedure
    .input(z.object({ key_id: z.string().optional(), limit: z.number().int().min(1).max(200).default(50) }))
    .query(async ({ input, ctx }) => {
      const tenantId = resolveTenantId(ctx.user as never);

      const entries = input.key_id
        ? await rows(sql`
            SELECT id, action, actor_id, entity_id, new_value, created_at
            FROM audit_trail
            WHERE tenant_id = ${tenantId} AND entity_type = 'api_key' AND entity_id = ${input.key_id}
            ORDER BY created_at DESC LIMIT ${input.limit}`)
        : await rows(sql`
            SELECT id, action, actor_id, entity_id, new_value, created_at
            FROM audit_trail
            WHERE tenant_id = ${tenantId} AND entity_type = 'api_key'
            ORDER BY created_at DESC LIMIT ${input.limit}`);

      return entries.map(e => ({
        id: String((e as Record<string, unknown>).id),
        key_id: String((e as Record<string, unknown>).entity_id ?? ''),
        action: String((e as Record<string, unknown>).action ?? ''),
        actor: String((e as Record<string, unknown>).actor_id ?? ''),
        detail: (e as Record<string, unknown>).new_value ?? null,
        timestamp: new Date(String((e as Record<string, unknown>).created_at)).getTime(),
      }));
    }),

  /**
   * Verifies a presented key. Used by API authentication, not by the UI.
   *
   * Compared in constant time: a plain `===` on a hash leaks its bytes through
   * timing, which is enough to forge one given enough attempts.
   */
  verify: protectedProcedure
    .input(z.object({ key: z.string().min(8).max(512) }))
    .mutation(async ({ input, ctx }) => {
      const tenantId = resolveTenantId(ctx.user as never);
      const presented = hashKey(input.key);

      const candidates = await rows<KeyRow>(sql`
        SELECT * FROM api_keys
        WHERE tenant_id = ${tenantId} AND is_active = true
          AND (expires_at IS NULL OR expires_at > NOW())`);

      const match = candidates.find(c => {
        const a = Buffer.from(c.key_hash, 'hex');
        const b = Buffer.from(presented, 'hex');
        return a.length === b.length && timingSafeEqual(a, b);
      });

      if (!match) return { valid: false as const };

      await rows(sql`UPDATE api_keys SET last_used_at = NOW() WHERE id = ${match.id}`);
      return {
        valid: true as const,
        id: String(match.id),
        scopes: normalizeScopes(match.scopes),
        rate_limit: match.rate_limit,
      };
    }),
});
