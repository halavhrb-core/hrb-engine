/**
 * OAuth Adapters for Google, Microsoft, Apple.
 * Each adapter provides: getAuthUrl, handleCallback.
 * All use PKCE where supported.
 * Credentials come from environment variables.
 */
import crypto from "crypto";
import { createRemoteJWKSet, jwtVerify } from "jose";

export interface OAuthConfig {
  clientId: string;
  clientSecret: string;
  redirectUri: string;
}

export interface OAuthUserInfo {
  provider: "google" | "microsoft" | "apple";
  providerId: string;
  email: string;
  name: string;
  picture?: string;
  googleAuthoritativeEmail?: boolean;
}

const googleJwks = createRemoteJWKSet(
  new URL("https://www.googleapis.com/oauth2/v3/certs"),
);

// ═══════════════════════════════════════════════════════════
// GOOGLE OAuth 2.0
// ═══════════════════════════════════════════════════════════
function googleRedirectUri(): string {
  // Login and signup must use the same registered callback, including when
  // only PUBLIC_APP_URL is set. Never infer it from an incoming Host header.
  const canonical = "https://hrb.it.com";
  const configured = process.env.APP_URL?.trim() || process.env.PUBLIC_APP_URL?.trim() || canonical;
  try {
    const base = new URL(configured);
    const local = process.env.NODE_ENV !== "production" &&
      ["localhost", "127.0.0.1", "[::1]"].includes(base.hostname) &&
      ["http:", "https:"].includes(base.protocol);
    if ((!local && base.origin !== canonical) || base.username || base.password ||
        base.pathname !== "/" || base.search || base.hash) return "";
    return new URL("/api/auth/callback/google", base).href;
  } catch {
    return "";
  }
}

export class GoogleOAuth {
  private config: OAuthConfig;

  constructor() {
    this.config = {
      clientId: process.env.GOOGLE_CLIENT_ID?.trim() || "",
      clientSecret: process.env.GOOGLE_CLIENT_SECRET?.trim() || "",
      redirectUri: googleRedirectUri(),
    };
  }

  isConfigured(): boolean {
    return !!(this.config.clientId && this.config.clientSecret && this.config.redirectUri);
  }

  get identityClientId(): string { return this.config.clientId; }

  get loginOrigin(): string {
    return this.config.redirectUri ? new URL(this.config.redirectUri).origin : "";
  }

  getAuthUrl(state: string, codeVerifier?: string): string {
    if (!this.isConfigured()) throw new Error("Google OAuth is not configured");
    const params = new URLSearchParams({
      client_id: this.config.clientId,
      redirect_uri: this.config.redirectUri,
      response_type: "code",
      scope: "openid email profile",
      state,
      access_type: "offline",
      prompt: "consent",
    });

    if (codeVerifier) {
      const codeChallenge = crypto
        .createHash("sha256")
        .update(codeVerifier)
        .digest("base64url");
      params.set("code_challenge", codeChallenge);
      params.set("code_challenge_method", "S256");
    }

    return `https://accounts.google.com/o/oauth2/v2/auth?${params}`;
  }

  async handleCallback(code: string, codeVerifier?: string): Promise<OAuthUserInfo> {
    if (!this.isConfigured()) throw new Error("Google OAuth is not configured");
    const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code,
        client_id: this.config.clientId,
        client_secret: this.config.clientSecret,
        redirect_uri: this.config.redirectUri,
        grant_type: "authorization_code",
        ...(codeVerifier ? { code_verifier: codeVerifier } : {}),
      }),
    });

    if (!tokenRes.ok) {
      // Never include the provider response body here: OAuth token errors can
      // contain correlation details that do not belong in application logs.
      throw new Error(`Google token exchange failed: ${tokenRes.status}`);
    }

    const tokens = await tokenRes.json() as { id_token?: string; access_token?: string };
    if (!tokens.id_token) throw new Error("Google ID token missing");

    return this.verifyIdentity({ id_token: tokens.id_token });
  }

  async verifyIdentity(tokens: { id_token: string }, nonce?: string): Promise<OAuthUserInfo> {
    if (!this.config.clientId) throw new Error("Missing Google audience");
    // A decoded JWT is not an authenticated identity. Verify Google's signature,
    // issuer and this HRB client audience before accepting sub/email.
    const { payload } = await jwtVerify(tokens.id_token, googleJwks, {
      algorithms: ["RS256"],
      audience: this.config.clientId,
      issuer: ["https://accounts.google.com", "accounts.google.com"],
      requiredClaims: ["iat", "exp", "sub"],
      ...(nonce !== undefined ? { maxTokenAge: 600, clockTolerance: 5 } : {}),
    });
    if (nonce !== undefined && (!nonce || payload.nonce !== nonce ||
        payload.aud !== this.config.clientId ||
        (payload.azp !== undefined && payload.azp !== this.config.clientId))) {
      throw new Error("Invalid Google transaction");
    }

    if (
      typeof payload.sub !== "string" ||
      !payload.sub.trim() ||
      typeof payload.email !== "string" ||
      !payload.email.trim() ||
      payload.email_verified !== true
    ) {
      throw new Error("Google identity is missing a verified email or subject");
    }

    const email = payload.email.trim().toLowerCase();
    // A verified external address alone doesn't establish current mailbox
    // ownership. Only Gmail or the account's signed Workspace domain may
    // initiate an email-based first link to an existing account.
    const domain = email.split("@")[1];
    return {
      provider: "google",
      providerId: payload.sub,
      email,
      googleAuthoritativeEmail: domain === "gmail.com" ||
        (typeof payload.hd === "string" && !!domain && payload.hd.toLowerCase() === domain),
      name:
        typeof payload.name === "string" && payload.name.trim()
          ? payload.name.trim()
          : payload.email,
      picture: typeof payload.picture === "string" ? payload.picture : undefined,
    };
  }
}

// ═══════════════════════════════════════════════════════════
// MICROSOFT OAuth 2.0 (Azure AD / Entra ID)
// ═══════════════════════════════════════════════════════════
export class MicrosoftOAuth {
  private config: OAuthConfig;
  private tenantId: string;

  constructor() {
    this.tenantId = process.env.MICROSOFT_TENANT_ID || "common";
    this.config = {
      clientId: process.env.MICROSOFT_CLIENT_ID || "",
      clientSecret: process.env.MICROSOFT_CLIENT_SECRET || "",
      redirectUri: `${process.env.APP_URL || ""}/api/auth/callback/microsoft`,
    };
  }

  isConfigured(): boolean {
    return !!(this.config.clientId && this.config.clientSecret);
  }

  getAuthUrl(state: string, codeVerifier?: string): string {
    const params = new URLSearchParams({
      client_id: this.config.clientId,
      redirect_uri: this.config.redirectUri,
      response_type: "code",
      scope: "openid email profile User.Read",
      state,
      response_mode: "query",
    });

    if (codeVerifier) {
      const codeChallenge = crypto
        .createHash("sha256")
        .update(codeVerifier)
        .digest("base64url");
      params.set("code_challenge", codeChallenge);
      params.set("code_challenge_method", "S256");
    }

    return `https://login.microsoftonline.com/${this.tenantId}/oauth2/v2.0/authorize?${params}`;
  }

  async handleCallback(code: string, codeVerifier?: string): Promise<OAuthUserInfo> {
    const tokenRes = await fetch(
      `https://login.microsoftonline.com/${this.tenantId}/oauth2/v2.0/token`,
      {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          code,
          client_id: this.config.clientId,
          client_secret: this.config.clientSecret,
          redirect_uri: this.config.redirectUri,
          grant_type: "authorization_code",
          ...(codeVerifier ? { code_verifier: codeVerifier } : {}),
        }),
      }
    );

    if (!tokenRes.ok) {
      throw new Error(`Microsoft token exchange failed: ${tokenRes.status}`);
    }

    const tokens = await tokenRes.json() as { access_token: string };

    // Get user profile from Microsoft Graph. The access token was obtained from
    // Microsoft's token endpoint for the exact authorization code + PKCE pair.
    const profileRes = await fetch("https://graph.microsoft.com/v1.0/me", {
      headers: { Authorization: `Bearer ${tokens.access_token}` },
    });

    if (!profileRes.ok) throw new Error("Failed to get Microsoft profile");
    const profile = await profileRes.json() as { id: string; mail: string; displayName: string; userPrincipalName: string };
    const email = (profile.mail || profile.userPrincipalName || "").trim().toLowerCase();
    if (!profile.id || !email.includes("@")) {
      throw new Error("Microsoft identity is missing an email or provider id");
    }

    return {
      provider: "microsoft",
      providerId: profile.id,
      email,
      name: profile.displayName || email,
    };
  }
}

// ═══════════════════════════════════════════════════════════
// APPLE Sign In
// ═══════════════════════════════════════════════════════════
export class AppleOAuth {
  private config: OAuthConfig;
  private teamId: string;
  private keyId: string;
  private privateKey: string;

  constructor() {
    this.config = {
      clientId: process.env.APPLE_CLIENT_ID || "",
      clientSecret: "", // Generated dynamically
      redirectUri: `${process.env.APP_URL || ""}/api/auth/callback/apple`,
    };
    this.teamId = process.env.APPLE_TEAM_ID || "";
    this.keyId = process.env.APPLE_KEY_ID || "";
    this.privateKey = process.env.APPLE_PRIVATE_KEY || "";
  }

  isConfigured(): boolean {
    return !!(this.config.clientId && this.teamId && this.keyId && this.privateKey);
  }

  private async generateClientSecret(): Promise<string> {
    const { SignJWT } = await import("jose");
    const key = crypto.createPrivateKey(this.privateKey.replace(/\\n/g, "\n"));

    return new SignJWT({})
      .setProtectedHeader({ alg: "ES256", kid: this.keyId })
      .setIssuer(this.teamId)
      .setAudience("https://appleid.apple.com")
      .setSubject(this.config.clientId)
      .setIssuedAt()
      .setExpirationTime("5m")
      .sign(key as any);
  }

  getAuthUrl(state: string): string {
    const params = new URLSearchParams({
      client_id: this.config.clientId,
      redirect_uri: this.config.redirectUri,
      response_type: "code id_token",
      scope: "name email",
      state,
      response_mode: "form_post",
    });

    return `https://appleid.apple.com/auth/authorize?${params}`;
  }

  async handleCallback(code: string): Promise<OAuthUserInfo> {
    const clientSecret = await this.generateClientSecret();

    const tokenRes = await fetch("https://appleid.apple.com/auth/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code,
        client_id: this.config.clientId,
        client_secret: clientSecret,
        redirect_uri: this.config.redirectUri,
        grant_type: "authorization_code",
      }),
    });

    if (!tokenRes.ok) {
      throw new Error(`Apple token exchange failed: ${tokenRes.status}`);
    }

    const tokens = await tokenRes.json() as { id_token: string };
    const payload = JSON.parse(
      Buffer.from(tokens.id_token.split(".")[1], "base64url").toString()
    );

    return {
      provider: "apple",
      providerId: payload.sub,
      email: payload.email || "",
      name: payload.email?.split("@")[0] || "Apple User",
    };
  }
}

// Factory
export const googleOAuth = new GoogleOAuth();
export const microsoftOAuth = new MicrosoftOAuth();
export const appleOAuth = new AppleOAuth();
