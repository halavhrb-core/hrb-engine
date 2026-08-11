export const MICROSOFT_DEFAULT_SCOPES = "openid profile email User.Read";
export const MICROSOFT_CONSUMER_TENANT_ID = "9188040d-6c67-4c5b-b112-36a304b66dad";

export type MicrosoftProviderConfig = {
  clientId: string;
  tenantAzureId: string;
  redirectUri: string;
  scopes: string;
  isEnabled: boolean;
  allowPersonalAccounts?: boolean;
  allowOrgAccounts?: boolean;
};

export type MicrosoftOAuthTransaction = {
  state: string;
  nonce: string;
  codeChallenge: string;
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function accountAccess(config: MicrosoftProviderConfig) {
  return {
    allowPersonalAccounts: config.allowPersonalAccounts ?? false,
    allowOrgAccounts: config.allowOrgAccounts ?? true,
  };
}

export function canonicalMicrosoftRedirectUri(publicAppUrl: string): string {
  const origin = new URL(publicAppUrl);
  origin.pathname = "/api/auth/microsoft/callback";
  origin.search = "";
  origin.hash = "";
  return origin.toString();
}

export function microsoftAuthority(config: MicrosoftProviderConfig): string {
  const { allowPersonalAccounts, allowOrgAccounts } = accountAccess(config);
  if (allowPersonalAccounts && allowOrgAccounts) return "common";
  if (allowPersonalAccounts) return "consumers";
  return config.tenantAzureId;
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
  const { allowPersonalAccounts, allowOrgAccounts } = accountAccess(config);
  if (!allowPersonalAccounts && !allowOrgAccounts) blockers.push("NO_ACCOUNT_TYPES_ENABLED");
  const scopes = new Set(config.scopes.trim().split(/\s+/).filter(Boolean));
  for (const required of ["openid", "profile", "email"]) {
    if (!scopes.has(required)) blockers.push(`MISSING_SCOPE_${required.toUpperCase()}`);
  }
  if (!hasClientSecret) blockers.push("MISSING_MICROSOFT_CLIENT_SECRET");
  return blockers;
}

/**
 * Converts readiness blockers to a safe operator-facing message.
 * Never includes client IDs, tenant IDs, secrets, or provider-returned payloads.
 */
export function microsoftOAuthReadinessMessage(blockers: string[]): string | null {
  if (blockers.length === 0) return null;
  if (blockers.includes("INVALID_CLIENT_ID")) {
    return "معرّف التطبيق (العميل) في Microsoft موجود لكنه غير صالح؛ يجب إدخال Application (client) ID الصحيح من Microsoft Entra.";
  }
  if (blockers.includes("INVALID_TENANT_ID")) {
    return "معرّف دليل Microsoft (Tenant ID) موجود لكنه غير صالح.";
  }
  if (blockers.includes("MISSING_MICROSOFT_CLIENT_SECRET")) {
    return "سر تطبيق Microsoft غير متاح في بيئة الخادم.";
  }
  if (blockers.includes("INVALID_REDIRECT_URI")) {
    return "عنوان الرجوع لتسجيل Microsoft لا يطابق العنوان الرسمي لمنصة HRB.";
  }
  if (blockers.includes("NO_ACCOUNT_TYPES_ENABLED")) {
    return "لم يتم السماح بأي نوع حساب Microsoft لتسجيل الدخول.";
  }
  if (blockers.some(blocker => blocker.startsWith("MISSING_SCOPE_"))) {
    return "صلاحيات Microsoft OIDC المطلوبة غير مكتملة.";
  }
  return "إعداد Microsoft موجود لكنه غير جاهز لتسجيل الدخول.";
}

export function validateMicrosoftTokenTenant(
  config: MicrosoftProviderConfig,
  tokenTenantId: string,
): string | null {
  if (!UUID.test(tokenTenantId)) return "INVALID_TOKEN_TENANT";
  const { allowPersonalAccounts, allowOrgAccounts } = accountAccess(config);
  const tokenTenant = tokenTenantId.toLowerCase();
  const isPersonal = tokenTenant === MICROSOFT_CONSUMER_TENANT_ID;
  if (isPersonal && !allowPersonalAccounts) return "PERSONAL_ACCOUNT_NOT_ALLOWED";
  if (!isPersonal && !allowOrgAccounts) return "ORGANIZATION_ACCOUNT_NOT_ALLOWED";
  if (!allowPersonalAccounts && allowOrgAccounts && tokenTenant !== config.tenantAzureId.toLowerCase()) {
    return "MICROSOFT_TENANT_MISMATCH";
  }
  return null;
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
  return `https://login.microsoftonline.com/${encodeURIComponent(microsoftAuthority(config))}/oauth2/v2.0/authorize?${params.toString()}`;
}
