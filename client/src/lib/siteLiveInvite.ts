// Keep the one-time invitation out of login URLs, server logs and OAuth state.
type LocationParts = Pick<Location, "pathname" | "search" | "hash">;
type InviteStorage = Pick<Storage, "getItem" | "setItem" | "removeItem">;
const validToken = (value: unknown): value is string =>
  typeof value === "string" && /^[a-f0-9]{64}$/.test(value);
const key = (id: string) => "hrb:site-live-invite:" + id;
const validId = (id: string) => /^[a-f0-9-]{36}$/i.test(id);
export function siteLiveAuthReturn(
  location: LocationParts,
  storage?: InviteStorage,
  now = Date.now()
): string {
  const base = location.pathname + location.search;
  if (location.pathname !== "/monitoring/connect") return base + location.hash;
  const id = new URLSearchParams(location.search).get("id") || "";
  const token = new URLSearchParams(location.hash.slice(1)).get("invite");
  if (validId(id) && validToken(token)) {
    try {
      storage?.setItem(
        key(id),
        JSON.stringify({ token, expiresAt: now + 15 * 60 * 1000 })
      );
    } catch {
      /* Never fall back to exposing a secret in a URL query. */
    }
  }
  return base;
}
export function readSiteLiveInvitation(
  id: string,
  fragment: string,
  storage?: InviteStorage,
  now = Date.now()
): string {
  if (!validId(id)) return "";
  const direct = new URLSearchParams(fragment.replace(/^#/, "")).get("invite");
  if (validToken(direct)) return direct;
  try {
    const saved = JSON.parse(storage?.getItem(key(id)) || "null");
    if (
      saved &&
      validToken(saved.token) &&
      Number.isFinite(saved.expiresAt) &&
      saved.expiresAt > now
    )
      return saved.token;
    storage?.removeItem(key(id));
  } catch {
    /* No usable local invitation. */
  }
  return "";
}
export function clearSiteLiveInvitation(
  id: string,
  storage?: InviteStorage
): void {
  try {
    storage?.removeItem(key(id));
  } catch {
    /* Best effort; server enforces single use. */
  }
}
export function browserInviteStorage(): Storage | undefined {
  try {
    return window.sessionStorage;
  } catch {
    return undefined;
  }
}
