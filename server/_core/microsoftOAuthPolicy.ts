export const MICROSOFT_DEFAULT_SCOPES = "openid profile email User.Read";

export type MicrosoftProviderConfig = {
  clientId: string;
  tenantAzureId: string;
  redirectUri: string;
  scopes: string;
  isEnabled: boolean;
};

export type MicrosoftOAuthTransaction = {
  state: string;
  nonce: string;
  codeChallenge: string;
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function canonicalMicrosoftRedirectUri(publicAppUrl: string): string {
  const origin = new URL(publicAppUrl);
  origin.pathname = "/api/auth/microsoft/callback";
  origin.search = "";
  origin.hash = "";
  return origin.toString();
}

export function validateMicrosoftProviderConfig(
  config: MicrosoftProviderConfig,
  publicAppUrl: string,
  hasClientSecret: boolean,
): string[] {
  const blockers: string[] = [];
  if (!UUID.test(config.clientId)) blockers.push("INVALID_CLIENT_ID");
  if (!UUID.test(config.tenantAzureId)) blockers.push("INVALID_TENANT_ID");
  if (config.redirectUri !== canonicalMicrosoftRedirectUri(publicAppUrl)) {
    blockers.push("INVALID_REDIRECT_URI");
  }
  const scopes = new Set(config.scopes.trim().split(/\s+/).filter(Boolean));
  for (const required of ["openid", "profile", "email"]) {
    if (!scopes.has(required)) blockers.push(`MISSING_SCOPE_${required.toUpperCase()}`);
  }
  if (!hasClientSecret) blockers.push("MISSING_MICROSOFT_CLIENT_SECRET");
  return blockers;
}

export function buildMicrosoftAuthorizationUrl(
  config: MicrosoftProviderConfig,
  transaction: MicrosoftOAuthTransaction,
): string {
  if (!transaction.state || !transaction.nonce || !transaction.codeChallenge) {
    throw new Error("Microsoft OAuth transaction is incomplete");
  }
  const params = new URLSearchParams({
    client_id: config.clientId,
    response_type: "code",
    redirect_uri: config.redirectUri,
    response_mode: "query",
    scope: config.scopes || MICROSOFT_DEFAULT_SCOPES,
    state: transaction.state,
    nonce: transaction.nonce,
    code_challenge: transaction.codeChallenge,
    code_challenge_method: "S256",
  });
  return `https://login.microsoftonline.com/${encodeURIComponent(config.tenantAzureId)}/oauth2/v2.0/authorize?${params.toString()}`;
}
