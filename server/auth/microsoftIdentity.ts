export interface MicrosoftIdentityClaims {
  tenantId: string;
  subject: string;
  objectId: string;
}

const MICROSOFT_TENANT_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MICROSOFT_OBJECT_ID = MICROSOFT_TENANT_ID;
const MICROSOFT_CLIENT_ID = MICROSOFT_TENANT_ID;
const ACCOUNT_EMAIL = /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/i;

export function normalizeMicrosoftTenantId(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const normalized = value.trim().toLowerCase();
  return MICROSOFT_TENANT_ID.test(normalized) ? normalized : null;
}

export function normalizeMicrosoftObjectId(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const normalized = value.trim().toLowerCase();
  return MICROSOFT_OBJECT_ID.test(normalized) ? normalized : null;
}

export function normalizeMicrosoftClientId(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const normalized = value.trim().toLowerCase();
  return MICROSOFT_CLIENT_ID.test(normalized) ? normalized : null;
}

export function normalizeMicrosoftRedirectUri(appUrl: unknown): string | null {
  if (typeof appUrl !== "string" || !appUrl.trim()) return null;
  try {
    const parsed = new URL(appUrl.trim());
    if (
      parsed.protocol !== "https:"
      || !parsed.hostname
      || parsed.username
      || parsed.password
      || parsed.pathname !== "/"
      || parsed.search
      || parsed.hash
    ) {
      return null;
    }
    return `${parsed.origin}/api/auth/callback/microsoft`;
  } catch {
    return null;
  }
}

/**
 * A guest UPN such as user_domain.com#EXT#@tenant.onmicrosoft.com is a
 * directory routing alias, not the external user's account email. Never use it
 * to claim a pre-provisioned HRB account by email.
 */
export function normalizeMicrosoftAccountEmail(
  mail: unknown,
  userPrincipalName: unknown,
): string | null {
  for (const value of [mail, userPrincipalName]) {
    if (typeof value !== "string") continue;
    const normalized = value.trim().toLowerCase();
    if (
      normalized.length > 0
      && normalized.length <= 254
      && !normalized.includes("#ext#@")
      && ACCOUNT_EMAIL.test(normalized)
    ) {
      return normalized;
    }
  }
  return null;
}

/**
 * Validate the security-sensitive claims after jose has verified the token
 * signature. Tenant, issuer, audience and browser nonce must all describe the
 * same authorization transaction before Graph profile data may be trusted.
 */
export function validateMicrosoftIdentityClaims(
  payload: Record<string, unknown>,
  expectedTenantId: string,
  expectedClientId: string,
  expectedNonce: string,
): MicrosoftIdentityClaims | null {
  const tenantId = normalizeMicrosoftTenantId(expectedTenantId);
  const clientId = normalizeMicrosoftClientId(expectedClientId);
  if (!tenantId || !clientId || !expectedNonce) return null;

  const issuer = `https://login.microsoftonline.com/${tenantId}/v2.0`;
  const objectId = normalizeMicrosoftObjectId(payload.oid);
  const subject = typeof payload.sub === "string" ? payload.sub.trim() : "";
  if (
    typeof payload.tid !== "string"
    || payload.tid.trim().toLowerCase() !== tenantId
    || payload.iss !== issuer
    || payload.aud !== clientId
    || payload.nonce !== expectedNonce
    || subject.length === 0
    || subject.length > 255
    || !objectId
  ) {
    return null;
  }

  return {
    tenantId,
    subject,
    objectId,
  };
}


