const PLATFORM_OWNER_USER_IDS_ENV = "PLATFORM_OWNER_USER_IDS";

/**
 * Parses the explicit server-controlled platform-owner allow-list.
 * Invalid, empty, zero and negative identifiers are ignored so the boundary fails closed.
 */
export function parsePlatformOwnerUserIds(value?: string): ReadonlySet<number> {
  const ids = new Set<number>();

  for (const candidate of value?.split(",") ?? []) {
    const normalized = candidate.trim();
    if (!/^[1-9]\d*$/.test(normalized)) continue;

    const id = Number(normalized);
    if (Number.isSafeInteger(id)) ids.add(id);
  }

  return ids;
}

/**
 * Platform ownership is a dedicated global identity boundary.
 * Tenant membership alone can never satisfy it. A platform owner is admitted only
 * when their immutable database user id appears in the server-controlled allow-list
 * and the authenticated record still carries the admin role.
 */
export function isPlatformOwnerIdentity(
  identity: { id: number; role?: string },
  configuredIds = process.env[PLATFORM_OWNER_USER_IDS_ENV],
): boolean {
  return Number.isSafeInteger(identity.id)
    && identity.role === "admin"
    && parsePlatformOwnerUserIds(configuredIds).has(identity.id);
}

/**
 * One server-authoritative entry decision shared by password, OTP and OAuth.
 * The global owner lands on the progressive one-tap control surface first;
 * tenant administrators stay in their tenant admin shell and everyone else
 * enters the normal workspace.
 */
export function postLoginPathForIdentity(
  identity: { id: number; role?: string },
  configuredIds = process.env[PLATFORM_OWNER_USER_IDS_ENV],
): "/admin/platform" | "/admin" | "/dashboard" {
  if (isPlatformOwnerIdentity(identity, configuredIds)) return "/admin/platform";
  return identity.role === "admin" ? "/admin" : "/dashboard";
}

// In Madar a customer mailbox or password must not mint a platform session.
// This remains independent of whether the Google provider is currently online.
export function isMadarOwnerAccount(id: number): boolean {
  return process.env.HRB_APP_SCOPE === "business" &&
    parsePlatformOwnerUserIds(process.env.PLATFORM_OWNER_USER_IDS).has(id);
}

/** Read-only control-plane inspection requires the authenticated platform scope,
 * not merely the administrative role or membership in a subscriber company. */
export function isActivePlatformObserverOwner(
  identity: { id: number; role?: string; tenantId?: string | null; status?: string | null; isCron?: boolean } | null | undefined,
  configuredIds = process.env[PLATFORM_OWNER_USER_IDS_ENV],
): boolean {
  return Boolean(identity && identity.status === "active" &&
    identity.tenantId === "platform" && !identity.isCron &&
    isPlatformOwnerIdentity(identity, configuredIds));
}
