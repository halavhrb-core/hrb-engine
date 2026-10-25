export const COOKIE_NAME = "app_session_id";
export const ACCESS_COOKIE_NAME = "hrb_session";
export const REFRESH_COOKIE_NAME = "hrb_refresh_token";
export const ONE_YEAR_MS = 1000 * 60 * 60 * 24 * 365;
export const AXIOS_TIMEOUT_MS = 30_000;
export const UNAUTHED_ERR_MSG = 'Please login (10001)';
export const NOT_ADMIN_ERR_MSG = 'You do not have required permission (10002)';

export const OAUTH_STATE_COOKIE = "__Host-oauth_state";

export type OAuthState = { redirectUri: string; nonce?: string; returnPath?: string };

export const encodeOAuthState = (state: OAuthState): string =>
  btoa(JSON.stringify(state));

export const decodeOAuthState = (state: string): OAuthState => {
  let decoded: string;
  try {
    decoded = atob(state);
  } catch {
    return { redirectUri: "" };
  }
  try {
    const parsed = JSON.parse(decoded);
    if (parsed && typeof parsed.redirectUri === "string") return parsed;
  } catch {
    // Legacy links: `state` was a bare base64(redirectUri) with no nonce.
  }
  return { redirectUri: decoded };
};

export const resolveSafePostLoginPath = (
  path: string | null | undefined,
): string | null => {
  if (typeof path !== "string") return null;
  const trimmed = path.trim();
  if (!trimmed.startsWith("/") || trimmed.startsWith("//") || trimmed.includes("://")) return null;
  const question = trimmed.indexOf("?");
  const pathname = question === -1 ? trimmed : trimmed.slice(0, question);
  if (pathname !== "/activation") return null;
  const params = new URLSearchParams(question === -1 ? "" : trimmed.slice(question + 1));
  const token = params.get("retailClosure")?.trim() ?? "";
  if (!/^[A-Za-z0-9_-]{32,256}$/.test(token)) return null;
  if (Array.from(params.keys()).some(key => key !== "retailClosure")) return null;
  return `/activation?retailClosure=${encodeURIComponent(token)}`;
};
