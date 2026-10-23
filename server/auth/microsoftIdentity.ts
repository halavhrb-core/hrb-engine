export interface MicrosoftIdentityClaims {
  tenantId: string;
  subject: string;
  objectId: string;
}

const MICROSOFT_TENANT_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function normalizeMicrosoftTenantId(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const normalized = value.trim().toLowerCase();
  return MICROSOFT_TENANT_ID.test(normalized) ? normalized : null;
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
  if (!tenantId || !expectedClientId || !expectedNonce) return null;

  const issuer = `https://login.microsoftonline.com/${tenantId}/v2.0`;
  if (
    typeof payload.tid !== "string"
    || payload.tid.trim().toLowerCase() !== tenantId
    || payload.iss !== issuer
    || payload.aud !== expectedClientId
    || payload.nonce !== expectedNonce
    || typeof payload.sub !== "string"
    || payload.sub.length === 0
    || typeof payload.oid !== "string"
    || payload.oid.length === 0
  ) {
    return null;
  }

  return {
    tenantId,
    subject: payload.sub,
    objectId: payload.oid,
  };
}
