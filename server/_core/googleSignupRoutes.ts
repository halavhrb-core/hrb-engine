import { signupWorkspaceName, captureTrialAcceptance, isTrialAcceptance, TRIAL_REQUIRED, type TrialAcceptance } from "./trialAcceptance";
import { randomBytes, timingSafeEqual } from "node:crypto";
import type { Express, NextFunction, Request, Response } from "express";
import { jwtVerify, SignJWT } from "jose";
import { COOKIE_NAME, ONE_YEAR_MS } from "@shared/const";
import { identityClientId } from "../auth/googleIdentity";
import { googleOAuth, type OAuthUserInfo } from "../auth/oauth-adapters";
import { getSessionCookieOptions } from "./cookies";
import { ENV } from "./env";
import { sdk } from "./sdk";
import {
  normalizeSubscriberLabel,
  provisionVerifiedSubscriber,
  SubscriberProvisioningError,
} from "./subscriberProvisioning";

const TRANSACTION_TTL_MS = 10 * 60 * 1000;
const TRANSACTION_ISSUER = "hrb-google-signup";
const TRANSACTION_AUDIENCE = "hrb-google-signup-callback";

type GoogleSignupTransaction = {
  state: string;
  codeVerifier: string;
  businessName: string;
  trialAcceptance: TrialAcceptance;
};

const cookieName = () =>
  ENV.isProduction ? "__Host-google_signup_tx" : "google_signup_tx";

function secretKey() {
  if (ENV.cookieSecret.length < 32) {
    throw new Error("Session cookie signing secret must contain at least 32 characters");
  }
  return new TextEncoder().encode(ENV.cookieSecret);
}

function sameValue(left: string, right: string) {
  const a = Buffer.from(left);
  const b = Buffer.from(right);
  return a.length === b.length && timingSafeEqual(a, b);
}

async function signTransaction(transaction: GoogleSignupTransaction) {
  return new SignJWT(transaction)
    .setProtectedHeader({ alg: "HS256", typ: "JWT" })
    .setIssuer(TRANSACTION_ISSUER)
    .setAudience(TRANSACTION_AUDIENCE)
    .setIssuedAt()
    .setExpirationTime(Math.floor((Date.now() + TRANSACTION_TTL_MS) / 1000))
    .sign(secretKey());
}

async function verifyTransaction(value: string): Promise<GoogleSignupTransaction> {
  const { payload } = await jwtVerify(value, secretKey(), {
    algorithms: ["HS256"],
    issuer: TRANSACTION_ISSUER,
    audience: TRANSACTION_AUDIENCE,
  });
  const transaction = payload as Partial<GoogleSignupTransaction>;
  if (
    typeof transaction.state !== "string" || !transaction.state ||
    typeof transaction.codeVerifier !== "string" || !transaction.codeVerifier ||
    !isTrialAcceptance(transaction.trialAcceptance) ||
    !normalizeSubscriberLabel(transaction.businessName, 256)
  ) {
    throw new Error("Invalid Google signup transaction");
  }
  return transaction as GoogleSignupTransaction;
}

function clearTransactionCookie(res: Response) {
  res.clearCookie(cookieName(), {
    httpOnly: true,
    secure: ENV.isProduction,
    sameSite: "lax",
    path: "/",
  });
}

export async function finishGoogleSignup(
  req: Request, res: Response, identity: OAuthUserInfo, businessName: string | null,
  trialAcceptance?: TrialAcceptance,
): Promise<string> {
  if (!isTrialAcceptance(trialAcceptance)) return "/?auth_error=trial_terms_required";
  if (!businessName) throw new Error("Missing business name");
  const ownerName = normalizeSubscriberLabel(identity.name, 120) ?? "Google User";
  const subscriber = await provisionVerifiedSubscriber({
    email: identity.email,
    ownerName,
    businessName,
    provider: "google",
    trialAcceptance,
    providerId: identity.providerId,
  });
  const sessionToken = await sdk.createSessionToken(subscriber.openId, {
    name: subscriber.name,
    expiresInMs: ONE_YEAR_MS,
  });
  res.cookie(COOKIE_NAME, sessionToken, {
    ...getSessionCookieOptions(req),
    maxAge: ONE_YEAR_MS,
  });
  return subscriber.redirectTo;
}

/**
 * Explicit Google registration path.
 *
 * Login remains owned by /api/auth/oauth/google. Registration gets a separate
 * start address but deliberately reuses the already-registered Google callback
 * URI. This middleware handles the callback only when its signed signup
 * transaction cookie is present; otherwise it calls next() and the existing
 * login callback remains untouched.
 */
export function registerGoogleSignupRoutes(app: Express) {
  // Starting an ordinary Google login invalidates any abandoned signup
  // transaction so a second action in another tab cannot be misclassified.
  app.get(
    "/api/auth/oauth/google",
    (_req: Request, res: Response, next: NextFunction) => {
      clearTransactionCookie(res);
      next();
    },
  );

  app.get("/api/auth/signup/oauth/google", async (req: Request, res: Response) => {
    try {
      if (identityClientId() && !googleOAuth.isConfigured()) {
        clearTransactionCookie(res);
        res.set("Cache-Control", "no-store").redirect(302, req.query.accountType === "individual"
          ? "/login?mode=signup&accountType=individual" : "/login?mode=signup");
        return;
      }
      if (!googleOAuth.isConfigured()) {
        res.status(503).json({ error: "GOOGLE_OAUTH_NOT_READY" });
        return;
      }
      const businessName = normalizeSubscriberLabel(signupWorkspaceName(req.query), 256);
      if (!businessName) {
        res.status(400).json({ error: "BUSINESS_NAME_REQUIRED" });
        return;
      }

      const trialAcceptance = captureTrialAcceptance(req, true);
      if (!trialAcceptance) return void res.status(400).json(TRIAL_REQUIRED);
      const state = randomBytes(32).toString("base64url");
      const codeVerifier = randomBytes(64).toString("base64url");
      const transaction = await signTransaction({ state, codeVerifier, businessName, trialAcceptance });
      res.cookie(cookieName(), transaction, {
        httpOnly: true,
        secure: ENV.isProduction,
        sameSite: "lax",
        path: "/",
        maxAge: TRANSACTION_TTL_MS,
      });
      res.redirect(302, googleOAuth.getAuthUrl(state, codeVerifier));
    } catch {
      res.status(500).json({ error: "GOOGLE_SIGNUP_START_FAILED" });
    }
  });

  app.get(
    "/api/auth/callback/google",
    async (req: Request, res: Response, next: NextFunction) => {
      const transactionValue = req.cookies?.[cookieName()];
      if (typeof transactionValue !== "string" || !transactionValue) {
        next();
        return;
      }
      clearTransactionCookie(res);
      let profile = "";

      try {
        if (typeof req.query.error === "string") {
          throw new Error("Google rejected signup");
        }
        const code = typeof req.query.code === "string" ? req.query.code : "";
        const state = typeof req.query.state === "string" ? req.query.state : "";
        if (!code || !state) throw new Error("Missing Google callback fields");

        const transaction = await verifyTransaction(transactionValue);
        if (!sameValue(state, transaction.state)) {
          throw new Error("Google OAuth state mismatch");
        }

        if (transaction.trialAcceptance.accountType === "individual") profile = "&accountType=individual";
        const identity = await googleOAuth.handleCallback(code, transaction.codeVerifier);
        res.redirect(302, await finishGoogleSignup(req, res, identity, transaction.businessName, transaction.trialAcceptance));
      } catch (error) {
        if (error instanceof SubscriberProvisioningError) {
          if ((req.headers.accept ?? "").includes("application/json")) {
            res.status(error.httpStatus).json({
              error: error.code,
              message: error.publicMessage,
            });
            return;
          }
          const code = error.code === "ACCOUNT_ALREADY_EXISTS"
            ? "account_already_exists"
            : "google_signup_failed";
          res.redirect(
            302,
            `/login?mode=${code === "account_already_exists" ? "login" : "signup" + profile}&auth_error=${code}`,
          );
          return;
        }

        console.error("[Google Signup] Callback failed; details redacted");
        res.redirect(302, `/login?mode=signup${profile}&auth_error=google_signup_failed`);
      }
    },
  );
}
