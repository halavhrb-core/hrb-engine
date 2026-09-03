import { isPlatformOwnerIdentity } from "./platformOwner";

const PLATFORM_SUPPORT_USER_IDS_ENV = "PLATFORM_SUPPORT_USER_IDS";

/** Explicit server-side allow-list. Tenant roles never imply platform support. */
export function parsePlatformSupportUserIds(value?: string): ReadonlySet<number> {
  const ids = new Set<number>();
  for (const candidate of value?.split(",") ?? []) {
    const normalized = candidate.trim();
    if (!/^[1-9]\d*$/.test(normalized)) continue;
    const id = Number(normalized);
    if (Number.isSafeInteger(id)) ids.add(id);
  }
  return ids;
}

export function isPlatformSupportIdentity(
  identity: { id: number; role?: string },
  configuredIds = process.env[PLATFORM_SUPPORT_USER_IDS_ENV],
): boolean {
  if (isPlatformOwnerIdentity(identity)) return true;
  return Number.isSafeInteger(identity.id)
    && (identity.role === "admin" || identity.role === "user")
    && parsePlatformSupportUserIds(configuredIds).has(identity.id);
}

