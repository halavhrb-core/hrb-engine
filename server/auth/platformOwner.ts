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

/** Platform ownership is independent from tenant names and cannot be selected by a client. */
export function isPlatformOwnerIdentity(
  identity: { id: number; role: string },
  configuredIds = process.env[PLATFORM_OWNER_USER_IDS_ENV],
): boolean {
  return identity.role === "admin"
    && Number.isSafeInteger(identity.id)
    && parsePlatformOwnerUserIds(configuredIds).has(identity.id);
}
