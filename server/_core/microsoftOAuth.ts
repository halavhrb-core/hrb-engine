import { signupWorkspaceName, captureTrialAcceptance, isTrialAcceptance, TRIAL_REQUIRED, type TrialAcceptance } from "./trialAcceptance";
import { attachTenantMembership } from "./tenantMembership";
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { parse as parseCookieHeader } from "cookie";
import type { Express, Request, Response } from "express";
import { createRemoteJWKSet, decodeJwt, jwtVerify, SignJWT } from "jose";
import { sql } from "drizzle-orm";
import { COOKIE_NAME, ONE_YEAR_MS } from "@shared/const";
import * as db from "../db";
import { isPlatformOwnerIdentity, postLoginPathForIdentity } from "../auth/platformOwner";
import { getSessionCookieOptions } from "./cookies";
import { ENV } from "./env";
import {
  buildMicrosoftAuthorizationUrl,
  microsoftAuthority,
  MICROSOFT_CONSUMER_TENANT_ID,
  type MicrosoftProviderConfig,
  validateMicrosoftProviderConfig,
  validateMicrosoftTokenTenant,
} from "./microsoftOAuthPolicy";
import { sdk } from "./sdk";
import {
  normalizeSubscriberLabel,
  provisionVerifiedSubscriber,
  SubscriberProvisioningError,
} from "./subscriberProvisioning";

const TRANSACTION_TTL_MS = 10 * 60 * 1000;
const TRANSACTION_ISSUER = "hrb-microsoft-oauth";
const TRANSACTION_AUDIENCE = "hrb-microsoft-callback";

type ProviderRow = {
  client_id: string;
  tenant_azure_id: string;
  redirect_uri: string;
  scopes: string;
  is_enabled: boolean;
  allow_personal_accounts: boolean;
  allow_org_accounts: boolean;
};

type Transaction = {
  state: string;
  nonce: string;
  codeVerifier: string;
  clientId: string;
  tenantAzureId: string;
  redirectUri: string;
  allowPersonalAccounts: boolean;
  allowOrgAccounts: boolean;
  intent: "login" | "signup";
  businessName: string | null;
  trialAcceptance?: TrialAcceptance;
};

type ProvisionedUserRow = {
  id: number;
  openid: string;
  role: string;
  tenant_id: string;
  status: string;
  oauth_provider: string | null;
  oauth_provider_id: string | null;
};

const transactionCookieName = () =>
  ENV.isProduction ? "__Host-ms_oauth_tx" : "ms_oauth_tx";
const secretKey = () => {
  if (ENV.cookieSecret.length < 32)
    throw new Error("JWT_SECRET must contain at least 32 characters");
  return new TextEncoder().encode(ENV.cookieSecret);
};
const sameValue = (left: string, right: string) => {
  const a = Buffer.from(left);
  const b = Buffer.from(right);
  return a.length === b.length && timingSafeEqual(a, b);
};

async function getProvider(): Promise<MicrosoftProviderConfig | null> {
  const database = await db.getDb();
  if (!database) return null;
  const result = await database.execute(sql<ProviderRow>`
    SELECT client_id, tenant_azure_id, redirect_uri, scopes, is_enabled,
      allow_personal_accounts, allow_org_accounts
    FROM oauth_providers
    WHERE tenant_id = ${ENV.defaultTenantId} AND provider = 'microsoft'
    LIMIT 1
  `);
  const row = result.rows[0] as ProviderRow | undefined;
  return row
    ? {
        clientId: ENV.microsoftClientId || row.client_id,
        tenantAzureId: row.tenant_azure_id,
        redirectUri: row.redirect_uri,
        scopes: row.scopes,
        isEnabled: row.is_enabled,
        allowPersonalAccounts: row.allow_personal_accounts,
        allowOrgAccounts: row.allow_org_accounts,
      }
    : null;
}

async function recordAudit(
  action: string,
  outcome: "success" | "failure",
  req: Request,
  metadata: Record<string, unknown> = {},
) {
  try {
    const database = await db.getDb();
    if (!database) return;
    await database.execute(sql`
      INSERT INTO identity_audit_events
        (tenant_id, actor_open_id, action, outcome, ip_address, metadata)
      VALUES
        (${ENV.defaultTenantId}, ${"anonymous"}, ${action}, ${outcome}, ${req.ip ?? null}, ${JSON.stringify(metadata)}::jsonb)
    `);
  } catch {
    console.error("[Microsoft OAuth] Audit write failed; details redacted");
  }
}

async function signTransaction(transaction: Transaction) {
  return new SignJWT(transaction)
    .setProtectedHeader({ alg: "HS256", typ: "JWT" })
    .setIssuer(TRANSACTION_ISSUER)
    .setAudience(TRANSACTION_AUDIENCE)
    .setIssuedAt()
    .setExpirationTime(Math.floor((Date.now() + TRANSACTION_TTL_MS) / 1000))
    .sign(secretKey());
}

async function verifyTransaction(value: string): Promise<Transaction> {
  const { payload } = await jwtVerify(value, secretKey(), {
    algorithms: ["HS256"],
    issuer: TRANSACTION_ISSUER,
    audience: TRANSACTION_AUDIENCE,
  });
  const transaction = payload as Partial<Transaction>;
  for (const key of [
    "state",
    "nonce",
    "codeVerifier",
    "clientId",
    "tenantAzureId",
    "redirectUri",
  ] as const) {
    if (typeof transaction[key] !== "string" || !transaction[key])
      throw new Error(`Missing OAuth transaction field: ${key}`);
  }
  if (
    typeof transaction.allowPersonalAccounts !== "boolean" ||
    typeof transaction.allowOrgAccounts !== "boolean"
  ) {
    throw new Error("Missing Microsoft account policy in OAuth transaction");
  }

  // Transactions issued before federated signup was deployed have no intent.
  // Treat those as login so an in-flight, already-signed Microsoft login keeps
  // working through the rollout; signup remains explicit and requires its
  // business name to be present inside the signed transaction.
  const intent = transaction.intent === "signup" ? "signup" : "login";
  const businessName = intent === "signup"
    ? normalizeSubscriberLabel(transaction.businessName, 256)
    : null;
  if (intent === "signup" && !businessName) {
    throw new Error("Missing signup business name");
  }
  return {
    ...(transaction as Transaction),
    intent,
    businessName,
  };
}

function tokenEmail(payload: Record<string, unknown>): string | null {
  const candidate =
    typeof payload.preferred_username === "string"
      ? payload.preferred_username
      : typeof payload.email === "string"
        ? payload.email
        : "";
  return candidate.includes("@") ? candidate.trim().toLowerCase() : null;
}

export function isAllowedPlatformOwnerMicrosoftEmail(
  email: string,
  configuredOwnerEmails: readonly string[],
): boolean {
  return (
    configuredOwnerEmails.length === 0 ||
    configuredOwnerEmails.includes(email.toLowerCase())
  );
}

export async function microsoftLoginConfigured(): Promise<boolean> {
  try {
    const config = await getProvider();
    return !!config?.isEnabled && ENV.cookieSecret.length >= 32 &&
      validateMicrosoftProviderConfig(config, ENV.publicAppUrl, Boolean(ENV.microsoftClientSecret)).length === 0;
  } catch {
    return false;
  }
}

// An address is contact metadata. Only the same immutable Microsoft identity
// recorded at verified signup can authenticate the user. No implicit linking.
export function selectMicrosoftIdentity(
  rows: ProvisionedUserRow[], identityKey: string, email: string,
  ownerIds = process.env.PLATFORM_OWNER_USER_IDS,
  ownerEmails: readonly string[] = ENV.ownerMicrosoftEmails,
): ProvisionedUserRow | null {
  if (!identityKey || rows.length !== 1) return null;
  const user = rows[0];
  if (user.status !== "active" || user.oauth_provider !== "microsoft" ||
      user.oauth_provider_id !== identityKey) return null;
  const owner = isPlatformOwnerIdentity({ id: Number(user.id), role: user.role }, ownerIds);
  if (owner && (!ownerEmails.length || !isAllowedPlatformOwnerMicrosoftEmail(email, ownerEmails))) return null;
  return user;
}

async function resolveProvisionedUser(identityKey: string, email: string) {
  const database = await db.getDb();
  if (!database) return null;
  const result = await database.execute(sql<ProvisionedUserRow>`
    SELECT id, openid, role, tenant_id, status, oauth_provider, oauth_provider_id
    FROM users
    WHERE oauth_provider = 'microsoft' AND oauth_provider_id = ${identityKey}
    LIMIT 2
  `);
  const row = selectMicrosoftIdentity(result.rows as ProvisionedUserRow[], identityKey, email);
  if (!row) return null;
  const confirmed = await database.execute(sql<ProvisionedUserRow>`
    UPDATE users SET lastsignedin = now()
    WHERE id = ${row.id} AND openid = ${row.openid} AND status = 'active'
      AND oauth_provider = 'microsoft' AND oauth_provider_id = ${identityKey}
      AND role = ${row.role} AND tenant_id = ${row.tenant_id}
    RETURNING id, openid, role, tenant_id, status, oauth_provider, oauth_provider_id
  `);
  return selectMicrosoftIdentity(confirmed.rows as ProvisionedUserRow[], identityKey, email);
}

function microsoftIdentityKey(microsoftTenant: string, objectId: string) {
  return createHash("sha256")
    .update(`${microsoftTenant.toLowerCase()}:${objectId}`)
    .digest("base64url");
}

export function registerMicrosoftOAuthRoutes(app: Express) {
  app.get("/api/auth/oauth/microsoft", async (req: Request, res: Response) => {
    try {
      const config = await getProvider();
      if (!config || !config.isEnabled)
        return void res.status(503).json({ error: "MICROSOFT_OAUTH_DISABLED" });
      const blockers = validateMicrosoftProviderConfig(
        config,
        ENV.publicAppUrl,
        Boolean(ENV.microsoftClientSecret),
      );
      if (blockers.length)
        return void res
          .status(503)
          .json({ error: "MICROSOFT_OAUTH_NOT_READY", blockers });

      const intent = req.query.intent === "signup" ? "signup" : "login";
      const businessName = intent === "signup"
        ? normalizeSubscriberLabel(signupWorkspaceName(req.query), 256)
        : null;
      if (intent === "signup" && !businessName) {
        return void res.status(400).json({ error: "BUSINESS_NAME_REQUIRED" });
      }

      const trialAcceptance = intent === "signup" ? captureTrialAcceptance(req, true) : undefined;
      if (intent === "signup" && !trialAcceptance) return void res.status(400).json(TRIAL_REQUIRED);
      const state = randomBytes(32).toString("base64url");
      const nonce = randomBytes(32).toString("base64url");
      const codeVerifier = randomBytes(64).toString("base64url");
      const codeChallenge = createHash("sha256")
        .update(codeVerifier)
        .digest("base64url");
      const token = await signTransaction({
        state,
        nonce,
        codeVerifier,
        clientId: config.clientId,
        tenantAzureId: config.tenantAzureId,
        redirectUri: config.redirectUri,
        allowPersonalAccounts: config.allowPersonalAccounts ?? false,
        allowOrgAccounts: config.allowOrgAccounts ?? true,
        intent,
        businessName,
        trialAcceptance,
      });
      res.cookie(transactionCookieName(), token, {
        httpOnly: true,
        secure: ENV.isProduction,
        sameSite: "lax",
        path: "/",
        maxAge: TRANSACTION_TTL_MS,
      });
      res.redirect(
        302,
        buildMicrosoftAuthorizationUrl(config, { state, nonce, codeChallenge }),
      );
    } catch {
      await recordAudit("microsoft_oauth_start", "failure", req, {
        code: "START_FAILED",
      });
      res.status(500).json({ error: "MICROSOFT_OAUTH_START_FAILED" });
    }
  });

  app.get(
    "/api/auth/microsoft/callback",
    async (req: Request, res: Response) => {
      const transactionValue = parseCookieHeader(req.headers.cookie ?? "")[
        transactionCookieName()
      ];
      res.clearCookie(transactionCookieName(), {
        httpOnly: true,
        secure: ENV.isProduction,
        sameSite: "lax",
        path: "/",
      });
      let profile = "";
      try {
        if (typeof req.query.error === "string")
          throw new Error(`Microsoft returned ${req.query.error}`);
        const code = typeof req.query.code === "string" ? req.query.code : "";
        const state =
          typeof req.query.state === "string" ? req.query.state : "";
        if (!code || !state || !transactionValue)
          throw new Error("Missing code, state, or transaction");
        const transaction = await verifyTransaction(transactionValue);
        if (!sameValue(state, transaction.state))
          throw new Error("OAuth state mismatch");

        const config = await getProvider();
        if (
          !config ||
          !config.isEnabled ||
          config.clientId !== transaction.clientId ||
          config.tenantAzureId !== transaction.tenantAzureId ||
          config.redirectUri !== transaction.redirectUri ||
          (config.allowPersonalAccounts ?? false) !==
            transaction.allowPersonalAccounts ||
          (config.allowOrgAccounts ?? true) !== transaction.allowOrgAccounts
        ) {
          throw new Error("OAuth provider configuration changed during login");
        }

        const authority = microsoftAuthority(config);
        const tokenResponse = await fetch(
          `https://login.microsoftonline.com/${encodeURIComponent(authority)}/oauth2/v2.0/token`,
          {
            method: "POST",
            headers: { "content-type": "application/x-www-form-urlencoded" },
            body: new URLSearchParams({
              client_id: config.clientId,
              client_secret: ENV.microsoftClientSecret,
              grant_type: "authorization_code",
              code,
              code_verifier: transaction.codeVerifier,
              redirect_uri: config.redirectUri,
              scope: config.scopes,
            }),
          },
        );
        const tokenBody = (await tokenResponse.json()) as {
          id_token?: string;
          error?: string;
        };
        if (!tokenResponse.ok || !tokenBody.id_token)
          throw new Error(
            `Microsoft token exchange failed: ${tokenBody.error ?? tokenResponse.status}`,
          );

        const decoded = decodeJwt(tokenBody.id_token);
        const microsoftTenant =
          typeof decoded.tid === "string" ? decoded.tid : "";
        const tenantBlocker = validateMicrosoftTokenTenant(
          config,
          microsoftTenant,
        );
        if (tenantBlocker) throw new Error(tenantBlocker);

        const issuer = `https://login.microsoftonline.com/${microsoftTenant}/v2.0`;
        const jwks = createRemoteJWKSet(
          new URL(
            `https://login.microsoftonline.com/${encodeURIComponent(microsoftTenant)}/discovery/v2.0/keys`,
          ),
        );
        const { payload } = await jwtVerify(tokenBody.id_token, jwks, {
          algorithms: ["RS256"],
          audience: config.clientId,
          issuer,
        });
        if (payload.nonce !== transaction.nonce)
          throw new Error("OIDC nonce mismatch");
        if (payload.tid !== microsoftTenant)
          throw new Error("Microsoft tenant claim changed during verification");
        const objectId =
          typeof payload.oid === "string" ? payload.oid : payload.sub;
        if (!objectId) throw new Error("Microsoft identity is missing oid/sub");
        const email = tokenEmail(payload as Record<string, unknown>);
        if (!email)
          throw new Error("Microsoft identity is missing an email address");
        const identityKey = microsoftIdentityKey(microsoftTenant, objectId);

        if (transaction.intent === "signup") {
          if (!isTrialAcceptance(transaction.trialAcceptance)) throw new Error(TRIAL_REQUIRED.error);
          if (transaction.trialAcceptance.accountType === "individual") profile = "&accountType=individual";
          const ownerName = normalizeSubscriberLabel(
            typeof payload.name === "string" ? payload.name : email.split("@")[0],
            120,
          ) ?? "Microsoft User";
          const businessName = normalizeSubscriberLabel(transaction.businessName, 256);
          if (!businessName) throw new Error("Missing signup business name");

          const subscriber = await provisionVerifiedSubscriber({
            email,
            ownerName,
            businessName,
            provider: "microsoft",
            trialAcceptance: transaction.trialAcceptance,
            providerId: identityKey,
          });
          const sessionToken = await sdk.createSessionToken(subscriber.openId, {
            name: subscriber.name,
            primaryLogin: true,
            expiresInMs: ONE_YEAR_MS,
          });
          res.cookie(COOKIE_NAME, sessionToken, {
            ...getSessionCookieOptions(req),
            maxAge: ONE_YEAR_MS,
          });
          await recordAudit("microsoft_oauth_signup", "success", req, {
            microsoftTenant,
            accountType:
              microsoftTenant.toLowerCase() === MICROSOFT_CONSUMER_TENANT_ID
                ? "personal"
                : "organization",
            tenantId: subscriber.tenantId,
            identityKey,
          });
          res.redirect(302, subscriber.redirectTo);
          return;
        }

        const provisionedUser = await resolveProvisionedUser(identityKey, email);
        if (!provisionedUser)
          throw new Error(
            "Microsoft account is not uniquely provisioned in HRB",
          );

        const user = await db.getUserByOpenId(provisionedUser.openid);
        if (!user || user.id !== Number(provisionedUser.id) || user.status !== "active" ||
            user.oauthProvider !== "microsoft" || user.oauthProviderId !== identityKey)
          throw new Error("Microsoft link unavailable");
        await attachTenantMembership(user);

        const sessionToken = await sdk.createSessionToken(
          provisionedUser.openid,
          {
            name:
              typeof payload.name === "string"
                ? payload.name
                : "Microsoft user",
            primaryLogin: true,
            expiresInMs: ONE_YEAR_MS,
          },
        );
        res.cookie(COOKIE_NAME, sessionToken, {
          ...getSessionCookieOptions(req),
          maxAge: ONE_YEAR_MS,
        });

        const identity = { id: Number(user.id), role: user.role };
        const platformOwner = isPlatformOwnerIdentity(identity);
        await recordAudit("microsoft_oauth_callback", "success", req, {
          microsoftTenant,
          accountType:
            microsoftTenant.toLowerCase() === MICROSOFT_CONSUMER_TENANT_ID
              ? "personal"
              : "organization",
          platformOwner,
          tenantId: user.tenantId,
          identityKey,
        });
        // Enter the guarded customer home. Keep the owner console and new-signup
        // activation redirects separate, including when a user is a tenant admin.
        const target = postLoginPathForIdentity(identity);
        res.redirect(302, process.env.HRB_APP_SCOPE === "business" && !platformOwner ? "/" : target);
      } catch (error) {
        if (error instanceof SubscriberProvisioningError) {
          await recordAudit("microsoft_oauth_signup", "failure", req, {
            code: error.code,
          });
          const wantsJson = (req.headers.accept ?? "").includes(
            "application/json",
          );
          if (wantsJson) {
            res.status(error.httpStatus).json({
              error: error.code,
              message: error.publicMessage,
            });
            return;
          }
          const code = error.code === "ACCOUNT_ALREADY_EXISTS"
            ? "account_already_exists"
            : "microsoft_signup_failed";
          res.redirect(302, `/login?mode=${code === "account_already_exists" ? "login" : "signup" + profile}&auth_error=${code}`);
          return;
        }

        await recordAudit("microsoft_oauth_callback", "failure", req, {
          code: "CALLBACK_FAILED",
        });
        const wantsJson = (req.headers.accept ?? "").includes(
          "application/json",
        );
        if (wantsJson) {
          res.status(401).json({ error: "MICROSOFT_OAUTH_CALLBACK_FAILED" });
          return;
        }
        res.redirect(302, profile ? `/login?mode=signup${profile}&auth_error=microsoft_signup_failed` : "/login?error=microsoft_callback_failed");
      }
    },
  );
}
