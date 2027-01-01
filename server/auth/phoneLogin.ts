import { deliverWhatsAppCode, matchesWhatsApp, newWhatsAppChallenge, whatsappConfigured } from "./whatsappChallenge";
import { createHmac, randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { getDb } from "../db";
import { parsePlatformOwnerUserIds } from "./platformOwner";
import { isPlatformSupportIdentity } from "./platformSupport";
import {
  phoneProviderConfigured, sendPhoneChallenge, verifyPhoneChallenge, normalizeSaudiMobile,
} from "./phoneProvider";

type Delivery = "sms" | "whatsapp";
type Db = NonNullable<Awaited<ReturnType<typeof getDb>>>;
type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];
type Identity = { id: number; tenant_id: string };
// The provider times out at 5 seconds. Pad absent bindings and ordinary failures
// as well, so an incorrect trial code cannot distinguish them by SMS latency.
const responseFloor = () => new Promise<void>(resolve => setTimeout(resolve, 5100));
const validId = (n: unknown): n is number =>
  typeof n === "number" && Number.isSafeInteger(n) && n > 0 && n <= 2147483647;

function lookupKey(channel: Delivery) {
  const hex = process.env.HRB_ENCRYPTION_KEY ?? "";
  if (!(channel === "whatsapp" ? whatsappConfigured() : phoneProviderConfigured()) || !/^[0-9a-f]{64}$/i.test(hex)) return null;
  return createHmac("sha256", Buffer.from(hex, "hex")).update("HRB.phone-login.v1").digest();
}

function context(value: unknown, ip: string, linkUserId: number | undefined, channel: Delivery) {
  const key = lookupKey(channel);
  const phone = normalizeSaudiMobile(value);
  if (!key || !phone || !ip || ip.length > 64 || (linkUserId !== undefined && !validId(linkUserId))) return null;
  const digest = (kind: string, input: string) =>
    createHmac("sha256", key).update(kind + ":" + input).digest("hex");
  return { phone, phoneHash: digest("phone", phone), ipHash: digest("ip", ip),
    purpose: linkUserId === undefined ? "login" : "link", linkUserId };
}

type Context = NonNullable<ReturnType<typeof context>>;

export async function phoneReady(channel: Delivery = "sms"): Promise<boolean> {
  try {
    if (!lookupKey(channel)) return false;
    if (process.env.HRB_APP_SCOPE === "business" && process.env.NODE_ENV === "production") {
      const appUrl = process.env.PUBLIC_APP_URL || process.env.APP_URL;
      if (!appUrl || new URL(appUrl).origin !== "https://hrb.it.com") return false;
    }
    const db = await getDb();
    if (!db) return false;
    // Resolve the columns and each required grant as the actual application
    // role. No test SMS, challenge, insert or update is needed for readiness.
    const { rows } = await db.execute(sql`
      SELECT
        has_table_privilege('verified_phone_logins', 'SELECT')
        AND has_table_privilege('verified_phone_logins', 'INSERT')
        AND has_table_privilege('phone_login_challenges', 'SELECT')
        AND has_table_privilege('phone_login_challenges', 'INSERT')
        AND has_table_privilege('phone_login_challenges', 'UPDATE')
        AND has_table_privilege('phone_login_challenges', 'DELETE')
        AND has_any_column_privilege('users', 'UPDATE')
        AND has_any_column_privilege('tenant_memberships', 'UPDATE')
        AND has_any_column_privilege('tenants', 'UPDATE')
        AND NOT EXISTS (
          SELECT v.user_id, v.phone_hash, v.tenant_id, c.user_id, c.tenant_id, c.phone_hash,
            ${channel === "whatsapp" ? sql`c.whatsapp_mac,` : sql``} c.ip_hash, c.purpose, c.request_id, c.attempts, c.created_at, c.state,
            u.id, u.openid, u.tenant_id, u.status, u.role, m.user_open_id, m.tenant_id,
            m.status, m.tenant_role, t.id, t.is_active
          FROM verified_phone_logins v, phone_login_challenges c, users u,
            tenant_memberships m, tenants t LIMIT 0
        ) AS ready
    `);
    return rows.length === 1 && rows[0].ready === true;
  } catch {
    return false;
  }
}

// Only a trusted, recently reauthenticated session may supply linkUserId.
// An SMS must never authorize an admin, tenant owner, support or delegated role.
async function eligible(tx: Tx, ctx: Context): Promise<Identity | null> {
  const match = ctx.linkUserId === undefined
    ? sql`EXISTS (SELECT 1 FROM verified_phone_logins v
                 WHERE v.user_id = u.id AND v.tenant_id = m.tenant_id AND v.phone_hash = ${ctx.phoneHash})`
    : sql`u.id = ${ctx.linkUserId} AND NOT EXISTS (SELECT 1 FROM verified_phone_logins v
                 WHERE v.user_id = u.id OR v.phone_hash = ${ctx.phoneHash})`;
  const { rows } = await tx.execute(sql`
    SELECT u.id, m.tenant_id
    FROM users u
    JOIN tenant_memberships m ON m.user_open_id = u.openid AND m.status = 'active'
    JOIN tenants t ON t.id = m.tenant_id AND t.is_active
    WHERE u.status = 'active' AND u.role = 'user'
      AND m.tenant_role IN ('member', 'user') AND m.tenant_id = u.tenant_id
      AND m.tenant_id NOT IN ('default', '1') AND ${match}
    LIMIT 2 FOR SHARE OF u, m, t
  `);
  const row = rows[0] as Identity | undefined;
  if (rows.length !== 1 || !row || !validId(row.id) || !row.tenant_id ||
      (ctx.linkUserId !== undefined && ctx.linkUserId !== row.id) ||
      parsePlatformOwnerUserIds(process.env.PLATFORM_OWNER_USER_IDS).has(row.id) ||
      isPlatformSupportIdentity({ id: row.id, role: "user" })) return null;
  return row;
}

async function reserve(tx: Tx, ctx: Context, requestId: string, mac?: string): Promise<boolean> {
  const user = await eligible(tx, ctx);
  if (!user) return false;
  // Three transaction-scoped locks in fixed order. Limits include failed sends.
  await tx.execute(sql`SELECT pg_advisory_xact_lock(7410, hashtext(${ctx.ipHash}))`);
  await tx.execute(sql`SELECT pg_advisory_xact_lock(7411, hashtext(${ctx.phoneHash}))`);
  await tx.execute(sql`SELECT pg_advisory_xact_lock(7412, ${user.id})`);
  const { rows } = await tx.execute(sql`
    SELECT 1 FROM phone_login_challenges
    WHERE created_at > statement_timestamp() - interval '1 hour'
      AND (phone_hash = ${ctx.phoneHash} OR user_id = ${user.id} OR ip_hash = ${ctx.ipHash})
    HAVING count(*) FILTER (WHERE ip_hash = ${ctx.ipHash}
               AND created_at > statement_timestamp() - interval '5 minutes') >= 10
       OR count(*) FILTER (WHERE phone_hash = ${ctx.phoneHash} OR user_id = ${user.id}) >= 5
       OR count(*) FILTER (WHERE (phone_hash = ${ctx.phoneHash} OR user_id = ${user.id})
               AND created_at > statement_timestamp() - interval '60 seconds') > 0
  `);
  if (rows.length) return false;
  await tx.execute(sql`
    UPDATE phone_login_challenges SET state = 'spent'
    WHERE (phone_hash = ${ctx.phoneHash} OR user_id = ${user.id}) AND state <> 'spent'
  `);
  await tx.execute(sql`
    INSERT INTO phone_login_challenges (request_id, user_id, tenant_id, purpose, phone_hash, ip_hash${mac ? sql`, whatsapp_mac` : sql``})
    VALUES (${requestId}, ${user.id}, ${user.tenant_id}, ${ctx.purpose}, ${ctx.phoneHash}, ${ctx.ipHash}${mac ? sql`, ${mac}` : sql``})
  `);
  // Only expired temporary reservations are eligible for cleanup.
  await tx.execute(sql`
    DELETE FROM phone_login_challenges WHERE request_id IN (
      SELECT request_id FROM phone_login_challenges
      WHERE created_at < statement_timestamp() - interval '24 hours' LIMIT 50 FOR UPDATE SKIP LOCKED
    )
  `);
  return true;
}

// The same opaque response and minimum response time apply to unbound, throttled
// and accepted destinations. Never hold a database connection during provider I/O.
export async function startPhone(phone: unknown, ip: string, linkUserId?: number, channel: Delivery = "sms"): Promise<string> {
  const requestId = randomUUID();
  const ctx = context(phone, ip, linkUserId, channel);
  if (!ctx) return requestId;
  const padding = responseFloor();
  try {
    const db = await getDb();
    const auth = channel === "whatsapp" ? newWhatsAppChallenge(requestId) : null;
    if (!db || !await db.transaction(tx => reserve(tx, ctx, requestId, auth?.mac))) return requestId;
    const sent = auth ? await deliverWhatsAppCode(ctx.phone, auth.code) : await sendPhoneChallenge(ctx.phone, requestId);
    await db.execute(sql`
      UPDATE phone_login_challenges SET state = ${sent ? "sent" : "spent"}
      WHERE request_id = ${requestId} AND state = 'sending'
        AND created_at > clock_timestamp() - interval '5 minutes'
    `);
  } catch {
    // Undelivered or uncertain requests cannot be used for verification.
  } finally {
    await padding;
  }
  return requestId;
}

export async function finishPhone(
  phone: unknown, challenge: unknown, code: unknown, ip: string, linkUserId?: number, channel: Delivery = "sms",
): Promise<number | null> {
  const ctx = context(phone, ip, linkUserId, channel);
  if (!ctx || typeof challenge !== "string" ||
      !/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(challenge) ||
      typeof code !== "string" || !/^[0-9]{4,8}$/.test(code)) return null;
  const padding = responseFloor();
  let verified: number | null = null;
  try {
    const db = await getDb();
    if (!db) return null;
    // Atomically claim a single verification attempt before contacting the
    // provider. A timeout or interrupted handler leaves a fail-closed reservation.
    const claim = await db.execute(sql`
      UPDATE phone_login_challenges SET state = 'checking', attempts = attempts + 1
      WHERE request_id = ${challenge} AND state = 'sent' AND attempts < 5
        AND purpose = ${ctx.purpose} AND phone_hash = ${ctx.phoneHash} AND ip_hash = ${ctx.ipHash}
        AND created_at > clock_timestamp() - interval '5 minutes'
        ${ctx.linkUserId === undefined ? sql`` : sql`AND user_id = ${ctx.linkUserId}`}
      AND (to_jsonb(phone_login_challenges)->>'whatsapp_mac' IS NOT NULL) = ${channel === "whatsapp"}
      RETURNING user_id${channel === "whatsapp" ? sql`, whatsapp_mac` : sql``}
    `);
    if (claim.rows.length !== 1) return null;
    const matches = channel === "whatsapp"
      ? matchesWhatsApp(challenge, code, claim.rows[0].whatsapp_mac)
      : await verifyPhoneChallenge(ctx.phone, challenge, code);
    if (!matches) {
      await db.execute(sql`
        UPDATE phone_login_challenges SET state = CASE WHEN attempts < 5 THEN 'sent' ELSE 'spent' END
        WHERE request_id = ${challenge} AND state = 'checking'
      `);
      return null;
    }
    verified = await db.transaction(async tx => {
      const consumed = await tx.execute(sql`
        UPDATE phone_login_challenges SET state = 'spent'
        WHERE request_id = ${challenge} AND state = 'checking'
          AND created_at > clock_timestamp() - interval '5 minutes'
        RETURNING user_id, tenant_id
      `);
      if (consumed.rows.length !== 1) return null;
      const user = await eligible(tx, ctx);
      const row = consumed.rows[0];
      if (!user || user.id !== row.user_id || user.tenant_id !== row.tenant_id) return null;
      if (ctx.linkUserId !== undefined) {
        const result = await tx.execute(sql`
          INSERT INTO verified_phone_logins (user_id, tenant_id, phone_hash)
          VALUES (${user.id}, ${user.tenant_id}, ${ctx.phoneHash})
          ON CONFLICT DO NOTHING RETURNING user_id
        `);
        if (result.rows.length !== 1) return null;
      }
      return user.id;
    });
    return verified;
  } catch {
    return null;
  } finally {
    if (verified === null) await padding;
  }
}
