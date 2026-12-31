import { createHash, randomBytes, randomUUID } from "node:crypto";
import type { Express, Request, Response } from "express";
import { sql } from "drizzle-orm";
import { COOKIE_NAME } from "@shared/const";
import { getDb } from "../db";
import { encryptSecret, decryptSecret } from "../_core/secretCrypto";
import { businessOwner } from "./businessOwner";
import { recordAuditEvent } from "./auditRecorder";
import { identityClientId } from "./googleIdentity";
import { authorizationUrl, exchange, GrantProblem, listGoogle, pairedAccount } from "./eliasGoogleProvider";

const origin = "https://hrb.it.com";
const endpoint = "/api/auth/owner/google/link";
const home = "/admin/agent-console?connect=google&googleLink=";
const cookie = "__Host-hrb_elias_google";
const flags = { secure: true, httpOnly: true, sameSite: "lax", path: "/" } as const;
const digest = (v: string) => createHash("sha256").update(v).digest("hex");
const uid = /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i;
const purpose = "hrb:business:platform:elias:google:readonly:v1";
type DB = NonNullable<Awaited<ReturnType<typeof getDb>>>;
type Account = {
  owner: number;
  client: string;
  purpose: string;
  email: string;
  refresh: string;
  version: string;
};
type Outcome = "denied" | "retry" | "partial" | "expired" | "missing" | "connected";
function client() {
  const id = identityClientId();
  // The link-specific name lets deployment leave existing login behavior unchanged.
  const secret = process.env.HRB_ELIAS_GOOGLE_CLIENT_SECRET?.trim();
  if (!id || !secret || !process.env.HRB_SECRET_ENCRYPTION_KEY?.trim()) return null;
  try {
    encryptSecret("configuration-check");
  } catch {
    return null;
  }
  return { id, secret };
}
function allowed(req: Request) {
  return (
    process.env.HRB_APP_SCOPE === "business" &&
    req.get("host")?.toLowerCase() === "hrb.it.com" &&
    (req.secure || req.get("x-forwarded-proto") === "https") &&
    typeof req.cookies?.[COOKIE_NAME] === "string" &&
    !!req.cookies[COOKIE_NAME] &&
    !req.get("authorization")
  );
}
function audit(owner: number, action: string, outcome: string, ok = true) {
  return recordAuditEvent({
    tenantId: "platform",
    userId: owner,
    action: "elias_google_" + action,
    entityType: "owner_google_link",
    correlationId: randomUUID(),
    auditStatus: ok ? "success" : "failure",
    metadata: { outcome },
  });
}
async function load(db: DB, owner: number, clientId: string) {
  const result = await db.execute(sql`SELECT version, sealed_grant FROM madar_owner_google_links
    WHERE owner_id=${owner} AND version IS NOT NULL`);
  if (!result.rows.length) return null;
  const item = result.rows[0];
  const value: Account = JSON.parse(decryptSecret(String(item.sealed_grant)));
  if (
    value.purpose !== purpose ||
    value.client !== clientId ||
    value.owner !== owner ||
    value.version !== item.version ||
    !value.refresh ||
    !value.email
  )
    throw new Error("INVALID_BINDING");
  return { grant: value, sealed: String(item.sealed_grant) };
}
const conflict = (res: Response) => res.status(409).json({ error: "RECONNECT" });
function transactionKey(req: Request, owner: number, state: string, verifier: string) {
  return digest(JSON.stringify([purpose, owner, state, verifier, req.cookies[COOKIE_NAME]]));
}
function protect(res: Response) {
  res.set("Cache-Control", "private, no-store");
  res.set("Referrer-Policy", "no-referrer");
}
export function registerEliasGoogleLink(app: Express) {
  // Register before signup/login. Only our namespaced state may take this route.
  app.get("/api/auth/callback/google", async (req, res, next) => {
    const state = req.query.state;
    if (Array.isArray(state) && state.some((s) => typeof s === "string" && s.startsWith("eg1."))) {
      protect(res);
      return res.redirect(303, home + "denied");
    }
    if (typeof state !== "string" || !state.startsWith("eg1.")) return next();
    protect(res);
    const finish = (result: Outcome) => res.redirect(303, home + result);
    let owner: number | undefined;
    try {
      if (!allowed(req) || !/^eg1\.[A-Za-z0-9_-]{43}$/.test(state)) return finish("denied");
      const actor = await businessOwner(req);
      const verifier = req.cookies[cookie];
      if (!actor || typeof verifier !== "string" || !/^[\w-]{86}$/.test(verifier)) return finish("denied");
      owner = actor.id;
      const config = client();
      const db = await getDb();
      if (!db || !config) return finish("retry");
      const key = transactionKey(req, actor.id, state, verifier);
      const claim = digest(randomBytes(32).toString("base64url"));
      // Claim once across replicas. A newer start or disconnect invalidates an ongoing exchange.
      const redeemed = await db.execute(sql`UPDATE madar_owner_google_links SET pending_digest=${claim}
        WHERE owner_id=${actor.id} AND pending_digest=${key} AND pending_until>now() RETURNING owner_id`);
      if (!redeemed.rows.length) return finish("expired");
      res.clearCookie(cookie, flags);
      const code = req.query.code;
      if (req.query.error !== undefined || typeof code !== "string" || !/^[!-~]{1,4096}$/.test(code))
        throw new GrantProblem("denied");
      const { access, refresh } = await exchange(config, { code, verifier });
      const email = await pairedAccount(access);
      const version = randomUUID();
      const sealed = encryptSecret(
        JSON.stringify({ version, owner: actor.id, purpose, client: config.id, email, refresh }),
      );
      const saved = await db.execute(sql`UPDATE madar_owner_google_links
        SET version=${version},sealed_grant=${sealed},pending_digest=NULL,pending_until=NULL,changed_at=now()
        WHERE owner_id=${actor.id} AND pending_digest=${claim} AND pending_until>now() RETURNING owner_id`);
      if (!saved.rows.length) return finish("expired");
      await audit(actor.id, "connect", "verified");
      return finish("connected");
    } catch (error) {
      const result =
        error instanceof GrantProblem && ["denied", "expired", "partial", "missing"].includes(error.message)
          ? (error.message as Outcome)
          : "retry";
      if (owner) await audit(owner, "connect", result, false);
      return finish(result);
    }
  });

  async function handle(req: Request, res: Response, op: "status" | "start" | "list" | "disconnect") {
    protect(res);
    try {
      if (
        !allowed(req) ||
        (req.get("sec-fetch-site") && req.get("sec-fetch-site") !== "same-origin") ||
        (op !== "status" &&
          (req.get("origin") !== origin || !req.is("application/json") || req.get("x-hrb-google") !== "1"))
      )
        return res.status(403).json({ error: "OWNER_ONLY" });
      const actor = await businessOwner(req);
      if (!actor) return res.status(403).json({ error: "OWNER_ONLY" });
      const owner = actor.id;
      const body = req.body;
      const fields = op === "list" ? "query,service,version" : op === "disconnect" ? "version" : "";
      if (
        Object.keys(req.query).length ||
        (op !== "status" &&
          (!body ||
            typeof body !== "object" ||
            Array.isArray(body) ||
            Object.keys(body).sort().join(",") !== fields)) ||
        (fields && (typeof body.version !== "string" || !uid.test(body.version))) ||
        (op === "list" &&
          (!["gmail", "drive"].includes(body.service) ||
            typeof body.query !== "string" ||
            body.query.length > 160))
      )
        return res.status(400).json({ error: "INVALID_REQUEST" });
      const config = client();
      if (!config && op === "status") return res.json({ configured: false, connected: false });
      const db = await getDb();
      if (!db) throw new Error("DB_UNAVAILABLE");
      if (op === "disconnect") {
        // Unlink only this integration. Google revocation can affect unrelated login grants.
        const removed = await db.execute(sql`DELETE FROM madar_owner_google_links
          WHERE owner_id=${owner} AND version=${body.version} RETURNING owner_id`);
        if (!removed.rows.length) return conflict(res);
        res.clearCookie(cookie, flags);
        await audit(owner, "disconnect", "local");
        return res.json({ disconnected: true });
      }
      if (!config) throw new Error("UNAVAILABLE");
      if (op === "status") {
        const grant = (await load(db, owner, config.id))?.grant;
        return res.json(
          grant
            ? { configured: true, connected: true, email: grant.email, version: grant.version }
            : { configured: true, connected: false },
        );
      }
      if (op === "start") {
        const state = "eg1." + randomBytes(32).toString("base64url");
        const verifier = randomBytes(64).toString("base64url");
        const key = transactionKey(req, owner, state, verifier);
        const opened =
          await db.execute(sql`INSERT INTO madar_owner_google_links (owner_id,pending_digest,pending_until)
          VALUES (${owner},${key},now()+interval '10 minutes')
          ON CONFLICT(owner_id) DO UPDATE SET pending_digest=excluded.pending_digest,pending_until=excluded.pending_until
          WHERE madar_owner_google_links.version IS NULL RETURNING owner_id`);
        if (!opened.rows.length) return conflict(res);
        res.cookie(cookie, verifier, { ...flags, maxAge: 600000 });
        return res.json({ url: authorizationUrl(config.id, state, verifier) });
      }
      const snapshot = await load(db, owner, config.id);
      if (!snapshot || snapshot.grant.version !== body.version) return conflict(res);
      const { grant } = snapshot;
      // Two tabs can refresh the same link version. Only mutate the exact
      // ciphertext we read, without holding a DB lock during Google requests.
      let expected = snapshot.sealed;
      try {
        const { access, refresh } = await exchange(config, { refresh: grant.refresh });
        if (refresh !== grant.refresh) {
          const sealed = encryptSecret(JSON.stringify({ ...grant, refresh }));
          const updated =
            await db.execute(sql`UPDATE madar_owner_google_links SET sealed_grant=${sealed},changed_at=now()
            WHERE owner_id=${owner} AND version=${grant.version}
              AND sealed_grant=${expected} RETURNING owner_id`);
          if (!updated.rows.length) return conflict(res);
          expected = sealed;
        }
        const items = await listGoogle(access, body.service, body.query);
        // Never show the old account's data after a concurrent switch or disconnect.
        const current = await db.execute(sql`SELECT owner_id FROM madar_owner_google_links
          WHERE owner_id=${owner} AND version=${grant.version}`);
        if (!current.rows.length) return conflict(res);
        await audit(owner, "list", body.service);
        return res.json({ items });
      } catch (error) {
        if (!(error instanceof GrantProblem)) throw error;
        await db.execute(sql`UPDATE madar_owner_google_links SET version=NULL,sealed_grant=NULL,changed_at=now()
          WHERE owner_id=${owner} AND version=${grant.version} AND sealed_grant=${expected}`);
        await audit(owner, "list", "reconnect", false);
        return conflict(res);
      }
    } catch {
      return res.status(503).json({ error: "UNAVAILABLE" });
    }
  }
  app.get(endpoint, (req, res) => handle(req, res, "status"));
  for (const op of ["start", "list", "disconnect"] as const) {
    app.post(endpoint + "/" + op, (req, res) => handle(req, res, op));
  }
}
