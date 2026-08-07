import { OAUTH_STATE_COOKIE, encodeOAuthState } from "@shared/const";

export { COOKIE_NAME, ONE_YEAR_MS } from "@shared/const";

/**
 * Start the configured OAuth login flow.
 *
 * Production safety rule: this function must never throw into the React tree.
 * HRB705 builds can legitimately be missing the Manus preview OAuth variables;
 * in that case callers receive `false` and can render a controlled login state
 * instead of crashing the whole application through ErrorBoundary.
 */
export const startLogin = (): boolean => {
  if (typeof window === "undefined") return false;

  const oauthPortalUrl = (import.meta.env.VITE_OAUTH_PORTAL_URL ?? "").trim();
  const appId = (import.meta.env.VITE_APP_ID ?? "").trim();

  if (!oauthPortalUrl || !appId) {
    return false;
  }

  try {
    const redirectUri = `${window.location.origin}/api/oauth/callback`;
    const nonce = crypto.randomUUID();
    document.cookie = `${OAUTH_STATE_COOKIE}=${nonce}; Path=/; Max-Age=600; SameSite=None; Secure`;
    const state = encodeOAuthState({ redirectUri, nonce });

    const portalBase = oauthPortalUrl.endsWith("/") ? oauthPortalUrl : `${oauthPortalUrl}/`;
    const url = new URL("app-auth", portalBase);
    url.searchParams.set("appId", appId);
    url.searchParams.set("redirectUri", redirectUri);
    url.searchParams.set("state", state);
    url.searchParams.set("type", "signIn");

    window.location.assign(url.toString());
    return true;
  } catch {
    return false;
  }
};
