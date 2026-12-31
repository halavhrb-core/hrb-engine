import { createHash, randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { decryptSecret, encryptSecret } from "../_core/secretCrypto";
import { getDb } from "../db";

export type OwnerGrant = {
  email: string;
  // Login Kit has an app-specific subject and does not supply an email.
  subject?: string;
  accessToken: string;
  refreshToken: string;
  scopes: string[];
  expiresAt: number;
};
// The UI sees only bindingVersion, which changes on consent, never on refresh.
// The private version is a revision for atomic updates of rotating credentials.
export type StoredGrant = OwnerGrant & { version: string; bindingVersion: string };
type Envelope = {
  binding: string;
  grant?: StoredGrant;
  pending?: { state: string; data: string; expiresAt: number; claim?: string };
};
type Row = { id: number; encrypted: string };
const statePattern = /^[A-Za-z0-9_-]{32,256}$/;
const uuid = /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i;
const unavailable = () => new Error("Owner connection store unavailable");

export function ownerConnectionStoreReady(): boolean {
  const key = process.env.HRB_SECRET_ENCRYPTION_KEY?.trim() ?? "";
  return (
    process.env.HRB_APP_SCOPE === "business" &&
    !!process.env.DATABASE_URL?.trim() &&
    (/^[a-f0-9]{64}$/i.test(key) ||
      (/^[A-Za-z0-9+/_-]{43}=?$/.test(key) && Buffer.from(key, "base64").length === 32))
  );
}

function validGrant(grant: OwnerGrant, provider: string) {
  const token = (s: string) => typeof s === "string" && s.length > 0 && s.length <= 16384 && !/\s/.test(s);
  return (
    (provider === "snapchat"
      ? grant.email === "" && typeof grant.subject === "string" && /^[!-~]{1,256}$/.test(grant.subject)
      : grant.subject === undefined && typeof grant.email === "string" &&
        grant.email.length <= 320 && /^[^\s@]+@[^\s@]+$/.test(grant.email)) &&
    token(grant.accessToken) &&
    token(grant.refreshToken) &&
    Number.isSafeInteger(grant.expiresAt) &&
    grant.expiresAt > 0 &&
    Array.isArray(grant.scopes) &&
    grant.scopes.length > 0 &&
    grant.scopes.length <= 64 &&
    grant.scopes.every((s) => token(s) && s.length <= 1024)
  );
}

// The authenticated platform owner ID must come from businessOwner(req). Keep
// private grants outside the enterprise catalogue's setup/credential fields.
export function ownerConnectionStore(
  ownerId: number,
  clientId: string,
  provider: "google" | "microsoft" | "snapchat" = "google",
) {
  if (
    !Number.isSafeInteger(ownerId) ||
    ownerId <= 0 ||
    !clientId?.trim() ||
    clientId.length > 512 ||
    (provider !== "google" && provider !== "microsoft" && provider !== "snapchat")
  )
    throw unavailable();
  const binding =
    "elias_owner_" +
    createHash("sha256")
      .update(JSON.stringify(["hrb:business:platform:oauth:v1", ownerId, provider, clientId]))
      .digest("base64url");
  function unpack(rows: Row[]): Envelope {
    if (!rows.length) return { binding };
    // Both the ciphertext and its owner/client binding must be intact. Never
    // turn a bad key or damaged record into "no grant" and overwrite it.
    if (rows.length !== 1 || !/^v1:[\w-]{16}:[\w-]{22}:[\w-]+$/.test(rows[0].encrypted)) throw unavailable();
    const data: Envelope = JSON.parse(decryptSecret(rows[0].encrypted));
    if (
      data.binding !== binding ||
      (data.grant &&
        (!validGrant(data.grant, provider) ||
          !uuid.test(data.grant.version) ||
          (data.grant.bindingVersion !== undefined && !uuid.test(data.grant.bindingVersion)))) ||
      (data.pending &&
        (!statePattern.test(data.pending.state) ||
          (data.pending.claim !== undefined && !statePattern.test(data.pending.claim)) ||
          typeof data.pending.data !== "string" ||
          !Number.isSafeInteger(data.pending.expiresAt)))
    )
      throw unavailable();
    // Older encrypted records have a single UUID. Preserve it until re-consent.
    if (data.grant) data.grant.bindingVersion ??= data.grant.version;
    return data;
  }
  async function database() {
    if (!ownerConnectionStoreReady()) throw unavailable();
    const db = await getDb();
    if (!db) throw unavailable();
    return db;
  }
  const select = sql`SELECT id, config->>'ownerConnection' AS encrypted FROM integration_registry
    WHERE tenant_id='platform' AND integration_type=${binding} LIMIT 2`;

  // There is no unique key for (tenant_id, integration_type). Lock even a
  // missing row across Cloud Run replicas. No provider calls occur in here.
  async function change<T>(edit: (record: Envelope) => { result: T; write: boolean }): Promise<T> {
    try {
      const db = await database();
      return await db.transaction(async (tx) => {
        await tx.execute(
          sql`SELECT pg_advisory_xact_lock(hashtext('hrb_owner_oauth'), hashtext(${binding}))`,
        );
        const rows = (await tx.execute(sql`${select} FOR UPDATE`)).rows as Row[];
        const data = unpack(rows);
        const { result, write } = edit(data);
        if (!write) return result;
        if (!data.grant && !data.pending) {
          await tx.execute(sql`DELETE FROM integration_registry
            WHERE tenant_id='platform' AND integration_type=${binding} AND id=${rows[0].id}`);
          return result;
        }
        const config = JSON.stringify({ ownerConnection: encryptSecret(JSON.stringify(data)) });
        if (rows.length) {
          await tx.execute(sql`UPDATE integration_registry SET config=${config}::jsonb, updated_at=NOW()
            WHERE tenant_id='platform' AND integration_type=${binding} AND id=${rows[0].id}`);
        } else {
          await tx.execute(sql`INSERT INTO integration_registry
            (tenant_id, name, integration_type, status, config, is_enabled)
            VALUES ('platform', 'إذن إلياس الخاص', ${binding}, 'DISABLED', ${config}::jsonb, false)`);
        }
        return result;
      });
    } catch {
      throw unavailable();
    }
  }
  return {
    async read(): Promise<StoredGrant | null> {
      try {
        const db = await database();
        return unpack((await db.execute(select)).rows as Row[]).grant ?? null;
      } catch {
        throw unavailable();
      }
    },
    async save(grant: OwnerGrant, expectedVersion: string | null): Promise<boolean> {
      if (!validGrant(grant, provider)) throw unavailable();
      return change((record) => {
        if ((record.grant?.version ?? null) !== expectedVersion) return { result: false, write: false };
        const { email, accessToken, refreshToken, scopes, expiresAt } = grant;
        const previous = record.grant;
        if (
          previous &&
          (previous.subject !== grant.subject ||
            previous.email.toLowerCase() !== email.toLowerCase() ||
            previous.scopes.length !== scopes.length ||
            previous.scopes.some((scope) => !scopes.includes(scope)))
        )
          return { result: false, write: false };
        const bindingVersion = previous?.bindingVersion ?? randomUUID();
        record.grant = {
          email,
          ...(provider === "snapchat" ? { subject: grant.subject } : {}),
          accessToken,
          refreshToken,
          scopes,
          expiresAt,
          bindingVersion,
          version: randomUUID(),
        };
        return { result: true, write: true };
      });
    },
    // Exchange runs outside a database transaction. A newer consent attempt or
    // disconnect must also invalidate a callback already talking to the provider.
    async complete(grant: OwnerGrant, expectedBinding: string | null, claim: string): Promise<boolean> {
      if (!validGrant(grant, provider) || !statePattern.test(claim)) throw unavailable();
      return change((record) => {
        if (
          (record.grant && record.grant.subject !== grant.subject) ||
          !record.pending ||
          record.pending.claim !== claim ||
          record.pending.expiresAt <= Date.now() ||
          (record.grant?.bindingVersion ?? null) !== expectedBinding
        )
          return { result: false, write: false };
        const { email, accessToken, refreshToken, scopes, expiresAt } = grant;
        record.grant = {
          email,
          ...(provider === "snapchat" ? { subject: grant.subject } : {}),
          accessToken,
          refreshToken,
          scopes,
          expiresAt,
          bindingVersion: randomUUID(),
          version: randomUUID(),
        };
        delete record.pending;
        return { result: true, write: true };
      });
    },
    async remove(expectedBinding: string): Promise<boolean> {
      return change((record) => {
        if (!record.grant || record.grant.bindingVersion !== expectedBinding)
          return { result: false, write: false };
        delete record.grant;
        delete record.pending;
        return { result: true, write: true };
      });
    },
    async issueState(state: string, data: string, expectedBinding?: string | null): Promise<boolean> {
      if (
        typeof state !== "string" ||
        !statePattern.test(state) ||
        typeof data !== "string" ||
        data.length > 16384
      )
        throw unavailable();
      return change((record) => {
        if (expectedBinding !== undefined && (record.grant?.bindingVersion ?? null) !== expectedBinding)
          return { result: false, write: false };
        record.pending = { state, data, expiresAt: Date.now() + 600_000 };
        return { result: true, write: true };
      });
    },
    async consumeState(state: string, claim?: string): Promise<string | null> {
      if (typeof state !== "string" || !statePattern.test(state)) return null;
      if (claim !== undefined && !statePattern.test(claim)) throw unavailable();
      return change<string | null>((record) => {
        const pending = record.pending;
        if (!pending || pending.claim || pending.state !== state) return { result: null, write: false };
        if (claim && pending.expiresAt > Date.now()) {
          record.pending = { ...pending, claim, data: "" };
          return { result: pending.data, write: true };
        }
        delete record.pending;
        return { result: pending.expiresAt > Date.now() ? pending.data : null, write: true };
      });
    },
  };
}
