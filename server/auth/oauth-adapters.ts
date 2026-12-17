/**
 * OAuth Adapters for Google, Microsoft, Apple.
 * Each adapter provides: getAuthUrl, handleCallback.
 * All use PKCE where supported.
 * Credentials come from environment variables.
 */
import crypto from "crypto";
import { createRemoteJWKSet, jwtVerify } from "jose";
import {
  normalizeMicrosoftAccountEmail,
  normalizeMicrosoftClientId,
  normalizeMicrosoftObjectId,
  normalizeMicrosoftRedirectUri,
  normalizeMicrosoftTenantId,
  validateMicrosoftIdentityClaims,
} from "./microsoftIdentity";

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
}

const googleJwks = createRemoteJWKSet(
  new URL("https://www.googleapis.com/oauth2/v3/certs"),
);

// ═══════════════════════════════════════════════════════════
// GOOGLE OAuth 2.0
// ═══════════════════════════════════════════════════════════
export class GoogleOAuth {
  private config: OAuthConfig;

  constructor() {
    this.config = {
      clientId: process.env.GOOGLE_CLIENT_ID || "",
      clientSecret: process.env.GOOGLE_CLIENT_SECRET || "",
      redirectUri: `${process.env.APP_URL || ""}/api/auth/callback/google`,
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

    // A decoded JWT is not an authenticated identity. Verify Google's signature,
    // issuer and this HRB client audience before accepting sub/email.
    const { payload } = await jwtVerify(tokens.id_token, googleJwks, {
      algorithms: ["RS256"],
      audience: this.config.clientId,
      issuer: ["https://accounts.google.com", "accounts.google.com"],
    });

    if (
      typeof payload.sub !== "string" ||
      !payload.sub ||
      typeof payload.email !== "string" ||
      !payload.email ||
      payload.email_verified !== true
    ) {
      throw new Error("Google identity is missing a verified email or subject");
    }

    return {
      provider: "google",
      providerId: payload.sub,
      email: payload.email.trim().toLowerCase(),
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
    this.tenantId = normalizeMicrosoftTenantId(process.env.MICROSOFT_TENANT_ID) || "";
    const clientId = normalizeMicrosoftClientId(process.env.MICROSOFT_CLIENT_ID);
    const redirectUri = normalizeMicrosoftRedirectUri(process.env.APP_URL);
    this.config = {
      clientId: clientId || "",
      clientSecret: process.env.MICROSOFT_CLIENT_SECRET || "",
      redirectUri: redirectUri || "",
    };
  }

  isConfigured(): boolean {
    return !!(
      this.config.clientId
      && this.config.clientSecret
      && this.config.redirectUri
      && this.tenantId
    );
  }

  getAuthUrl(state: string, codeVerifier: string, nonce: string): string {
    if (!this.isConfigured() || !nonce) {
      throw new Error("Microsoft OAuth requires an exact tenant and nonce");
    }
    const params = new URLSearchParams({
      client_id: this.config.clientId,
      redirect_uri: this.config.redirectUri,
      response_type: "code",
      scope: "openid email profile User.Read",
      state,
      nonce,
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

  async handleCallback(
    code: string,
    codeVerifier: string,
    expectedNonce: string,
  ): Promise<OAuthUserInfo> {
    if (!this.isConfigured() || !code || !codeVerifier || !expectedNonce) {
      throw new Error("Microsoft OAuth callback context is incomplete");
    }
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

    const tokens = await tokenRes.json() as { access_token?: string; id_token?: string };
    if (!tokens.access_token || !tokens.id_token) {
      throw new Error("Microsoft token response is incomplete");
    }

    const issuer = `https://login.microsoftonline.com/${this.tenantId}/v2.0`;
    const microsoftJwks = createRemoteJWKSet(
      new URL(`https://login.microsoftonline.com/${this.tenantId}/discovery/v2.0/keys`),
    );
    const { payload } = await jwtVerify(tokens.id_token, microsoftJwks, {
      algorithms: ["RS256"],
      audience: this.config.clientId,
      issuer,
    });
    const identity = validateMicrosoftIdentityClaims(
      payload,
      this.tenantId,
      this.config.clientId,
      expectedNonce,
    );
    if (!identity) {
      throw new Error("Microsoft identity claims are not bound to this transaction");
    }

    // Get user profile from Microsoft Graph. The access token was obtained from
    // Microsoft's token endpoint for the exact authorization code + PKCE pair.
    const profileRes = await fetch("https://graph.microsoft.com/v1.0/me", {
      headers: { Authorization: `Bearer ${tokens.access_token}` },
    });

    if (!profileRes.ok) throw new Error("Failed to get Microsoft profile");
    const profile = await profileRes.json() as { id: string; mail: string; displayName: string; userPrincipalName: string };
    const profileObjectId = normalizeMicrosoftObjectId(profile.id);
    const email = normalizeMicrosoftAccountEmail(
      profile.mail,
      profile.userPrincipalName,
    );
    if (profileObjectId !== identity.objectId || !email) {
      throw new Error("Microsoft identity is missing an email or provider id");
    }

    return {
      provider: "microsoft",
      providerId: identity.objectId,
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



