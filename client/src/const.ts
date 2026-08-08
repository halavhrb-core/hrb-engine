export { COOKIE_NAME, ONE_YEAR_MS } from "@shared/const";

/**
 * Canonical HRB production login entrypoint.
 * Microsoft Entra ID / Microsoft Account is the only interactive login path here.
 * State, nonce, PKCE, token validation, owner linking, and session issuance remain server-side.
 */
export const startLogin = (): boolean => {
  if (typeof window === "undefined") return false;
  try {
    window.location.assign("/api/auth/oauth/microsoft");
    return true;
  } catch {
    return false;
  }
};
