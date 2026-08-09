/**
 * OAuth Adapters for Google, Microsoft, Apple.
 * Each adapter provides: getAuthUrl, handleCallback.
 * All use PKCE where supported.
 * Credentials come from environment variables.
 */
import crypto from "crypto";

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
    // Exchange code for tokens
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
      const err = await tokenRes.text();
      throw new Error(`Google token exchange failed: ${err}`);
    }

    const tokens = await tokenRes.json() as { id_token: string; access_token: string };

    // Decode ID token (Google's tokens are JWTs)
    const payload = JSON.parse(
      Buffer.from(tokens.id_token.split(".")[1], "base64url").toString()
    );

    return {
      provider: "google",
      providerId: payload.sub,
      email: payload.email,
      name: payload.name || payload.email,
      picture: payload.picture,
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
      const err = await tokenRes.text();
      throw new Error(`Microsoft token exchange failed: ${err}`);
    }

    const tokens = await tokenRes.json() as { access_token: string };

    // Get user profile from Microsoft Graph
    const profileRes = await fetch("https://graph.microsoft.com/v1.0/me", {
      headers: { Authorization: `Bearer ${tokens.access_token}` },
    });

    if (!profileRes.ok) throw new Error("Failed to get Microsoft profile");
    const profile = await profileRes.json() as { id: string; mail: string; displayName: string; userPrincipalName: string };

    return {
      provider: "microsoft",
      providerId: profile.id,
      email: profile.mail || profile.userPrincipalName,
      name: profile.displayName,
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
      const err = await tokenRes.text();
      throw new Error(`Apple token exchange failed: ${err}`);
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
