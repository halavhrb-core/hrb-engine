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
};

type ProvisionedUserRow = {
  oauth_provider: string | null;
  oauth_provider_id: string | null;
  email: string | null;
  id: number;
  openid: string;
  role: string;
  tenant_id: string;
  status: string;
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

// Match exactly the identity stored at verified Microsoft signup. Email is
// mutable and must never select, link or replace an HRB account. A second
// binding (even an inactive one) is ambiguous and requires review.
export async function resolveProvisionedUser(
  identityKey: string,
  email: string,
): Promise<ProvisionedUserRow | null> {
  if (!identityKey || !email) return null;
  const database = await db.getDb();
  if (!database) return null;
  const result = await database.execute(sql<ProvisionedUserRow>`
    SELECT id, openid, role, tenant_id, status, email, oauth_provider, oauth_provider_id
    FROM users
    WHERE oauth_provider = 'microsoft' AND oauth_provider_id = ${identityKey}
    LIMIT 2
  `);
  const rows = result.rows as ProvisionedUserRow[];
  if (rows.length !== 1) return null;
  const row = rows[0];
  if (row.status !== "active" || row.oauth_provider !== "microsoft" ||
      row.oauth_provider_id !== identityKey || !row.openid?.trim()) return null;

  // Preserve the platform owner's additional allow-list and address check.
  if (isPlatformOwnerIdentity({ id: Number(row.id), role: row.role }) &&
      (row.email?.trim().toLowerCase() !== email.trim().toLowerCase() ||
       !isAllowedPlatformOwnerMicrosoftEmail(email, ENV.ownerMicrosoftEmails))) return null;
  return row;
}

export function microsoftIdentityKey(microsoftTenant: string, objectId: string) {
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
        ? normalizeSubscriberLabel(req.query.businessName, 256)
        : null;
      if (intent === "signup" && !businessName) {
        return void res.status(400).json({ error: "BUSINESS_NAME_REQUIRED" });
      }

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

        const identity = { id: Number(provisionedUser.id), role: provisionedUser.role };
        const platformOwner = isPlatformOwnerIdentity(identity);
        await recordAudit("microsoft_oauth_callback", "success", req, {
          microsoftTenant,
          accountType:
            microsoftTenant.toLowerCase() === MICROSOFT_CONSUMER_TENANT_ID
              ? "personal"
              : "organization",
          platformOwner,
          tenantId: provisionedUser.tenant_id,
          identityKey,
        });
        res.redirect(302, postLoginPathForIdentity(identity));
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
          res.redirect(302, `/login?mode=${code === "account_already_exists" ? "login" : "signup"}&auth_error=${code}`);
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
        res.redirect(302, "/login?error=microsoft_callback_failed");
      }
    },
  );
}