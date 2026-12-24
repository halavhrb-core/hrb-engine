import { signupWorkspaceName, captureTrialAcceptance, TRIAL_REQUIRED, type TrialAcceptance } from "../_core/trialAcceptance";
import { createHmac, randomBytes } from "node:crypto";
import type { Request, Response, Router } from "express";
import { sql } from "drizzle-orm";
import { getDb } from "../db";
import { googleOAuth, type OAuthUserInfo } from "./oauth-adapters";
import { normalizeSubscriberLabel, SubscriberProvisioningError } from "../_core/subscriberProvisioning";

const ttl = 600;
const origin = "https://hrb.it.com";
const options = { path: "/", secure: true, httpOnly: true, sameSite: "strict" } as const;
type Intent = "login" | "signup";
type Finish = (req: Request, res: Response, identity: OAuthUserInfo, name: string | null, trialAcceptance?: TrialAcceptance) => Promise<string>;

export function identityClientId(): string {
  const id = googleOAuth.identityClientId;
  return process.env.HRB_APP_SCOPE === "business" &&
    process.env.HRB_GOOGLE_IDENTITY_ENABLED === "true" &&
    (process.env.JWT_SECRET?.length ?? 0) >= 32 && googleOAuth.loginOrigin === origin &&
    typeof id === "string" && /^\d+-[\w-]+\.apps\.googleusercontent\.com$/.test(id)
    ? id : "";
}

function digest(purpose: string, value: string) {
  return createHmac("sha256", process.env.JWT_SECRET!)
    .update("hrb:business:google:" + purpose + ":" + value).digest("hex");
}

function challenge(intent: Intent, raw: string) {
  // The browser holds the random preimage in a host-only cookie. Google only
  // sees the HMAC, binding the signed response to this intent and start time.
  return digest(intent, raw);
}

// Serialise redemption across Cloud Run instances. Only a verified response
// reaches PostgreSQL. Use a separate purpose and an opaque lookup key so
// this never stores the credential or affects email OTP delivery limits.
async function redeem(nonce: string) {
  const db = await getDb();
  if (!db) throw new Error("Unavailable");
  const lookup = "gis:" + digest("lookup", nonce);
  return db.transaction(async tx => {
    await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext('hrb_google_identity'), hashtext(${lookup}))`);
    const prior = await tx.execute(sql`
      SELECT id FROM otp_codes WHERE email = ${lookup} AND purpose = 'google_identity' LIMIT 1
    `);
    if (prior.rows.length) return false;
    await tx.execute(sql`
      INSERT INTO otp_codes (email, code_hash, purpose, expires_at, used, used_at)
      VALUES (${lookup}, ${digest("used", nonce)}, 'google_identity', now() + interval '10 minutes', true, now())
    `);
    return true;
  });
}

function intentFor(req: Request, res: Response): Intent | undefined {
  res.set("Cache-Control", "no-store");
  if (!identityClientId()) {
    res.status(503).json({ error: "google_unavailable" });
    return;
  }
  if (req.get("host")?.toLowerCase() !== "hrb.it.com" ||
      !(req.secure || req.get("x-forwarded-proto") === "https") ||
      req.get("origin") !== origin || req.get("x-hrb-google") !== "1" ||
      !req.is("application/json") || (req.get("sec-fetch-site") && req.get("sec-fetch-site") !== "same-origin")) {
    res.status(403).json({ error: "origin_denied" });
    return;
  }
  if (req.body?.intent !== "login" && req.body?.intent !== "signup") {
    res.status(400).json({ error: "invalid_intent" });
    return;
  }
  return req.body.intent;
}

export function registerGoogleIdentity(router: Router, login: Finish, signup: Finish) {
  router.post("/google/challenge", (req, res) => {
    const intent = intentFor(req, res);
    if (!intent) return;
    const raw = Date.now() + "." + randomBytes(32).toString("base64url");
    res.cookie("__Host-hrb_gis_" + intent, raw, { ...options, maxAge: ttl * 1000 });
    res.json({ clientId: identityClientId(), nonce: challenge(intent, raw), expiresIn: ttl });
  });

  router.post("/google/credential", async (req, res) => {
    const intent = intentFor(req, res);
    if (!intent) return;
    const name = "__Host-hrb_gis_" + intent;
    const raw = req.cookies?.[name];
    res.clearCookie(name, options);
    const invalid = () => res.status(401).json({ error: "invalid_google_credential" });
    const business = intent === "signup" ? normalizeSubscriberLabel(signupWorkspaceName(req.body), 256) : null;
    if (intent === "signup" && !business) return res.status(400).json({ error: "business_name_required" });
    const credential = req.body.credential;
    if (typeof raw !== "string" || !/^\d{13}\.[\w-]{43}$/.test(raw) ||
        typeof credential !== "string" || !credential || credential.length > 8192) return invalid();
    const age = Date.now() - Number(raw.slice(0, 13));
    if (age < -5000 || age > ttl * 1000) return invalid();

    const nonce = challenge(intent, raw);
    let identity: OAuthUserInfo;
    try {
      identity = await googleOAuth.verifyIdentity({ id_token: credential }, nonce);
    } catch {
      return invalid();
    }
    try {
      const trialAcceptance = intent === "signup" ? captureTrialAcceptance(req) : undefined;
      if (intent === "signup" && !trialAcceptance) return res.status(400).json(TRIAL_REQUIRED);
      if (!await redeem(nonce)) return invalid();
      const path = await (intent === "login" ? login : signup)(req, res, identity, business, trialAcceptance);
      if (path.startsWith("/?auth_error=")) {
        const error = path.slice("/?auth_error=".length);
        return res.status(error === "db_unavailable" ? 503 : 403).json({ error });
      }
      return res.json({ redirectTo: path });
    } catch (error) {
      if (error instanceof SubscriberProvisioningError && error.code === "ACCOUNT_ALREADY_EXISTS")
        return res.status(409).json({ error: "account_already_exists" });
      console.error("[Google Identity] Session or provisioning failed");
      return res.status(500).json({ error: "google_failed" });
    }
  });
}
