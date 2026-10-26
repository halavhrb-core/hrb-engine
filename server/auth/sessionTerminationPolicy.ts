import {
  ACCESS_COOKIE_NAME,
  COOKIE_NAME,
  REFRESH_COOKIE_NAME,
} from "../../shared/const.ts";

export type SessionCookieClear = {
  name: string;
  path: "/" | "/api/auth";
};

export const SESSION_COOKIE_CLEAR_PLAN: readonly SessionCookieClear[] = [
  { name: ACCESS_COOKIE_NAME, path: "/" },
  { name: REFRESH_COOKIE_NAME, path: "/api/auth" },
  { name: COOKIE_NAME, path: "/" },
] as const;

export type SessionTerminationReceipt = {
  state:
    | "TERMINATED"
    | "SERVER_REVOCATION_UNAVAILABLE"
    | "SERVER_REVOCATION_ERROR"
    | "LOCAL_COOKIE_CLEAR_INCOMPLETE";
  localCookiesCleared: boolean;
  clearedCookieCount: number;
  serverRefreshRevocation:
    | "REVOKED"
    | "NO_REFRESH_TOKEN"
    | "UNAVAILABLE"
    | "ERROR";
  retryRequired: boolean;
};

type SessionTerminationInput = {
  refreshToken: string | null | undefined;
  revokeRefreshToken: (token: string) => Promise<boolean>;
  clearCookie: (cookie: SessionCookieClear) => void;
};

/**
 * Terminates a browser session without turning a local cookie clear into a
 * claim that the server-side refresh credential was revoked.
 *
 * Every cookie clear is attempted even if revocation or one clear fails.
 * The receipt is deliberately non-sensitive: it never contains tokens,
 * tenant identifiers, cookie values or exception text.
 */
export async function terminateSession(
  input: SessionTerminationInput,
): Promise<SessionTerminationReceipt> {
  const refreshToken =
    typeof input.refreshToken === "string" && input.refreshToken.trim()
      ? input.refreshToken
      : null;

  let serverRefreshRevocation:
    SessionTerminationReceipt["serverRefreshRevocation"] =
    "NO_REFRESH_TOKEN";

  if (refreshToken) {
    try {
      serverRefreshRevocation = (await input.revokeRefreshToken(refreshToken))
        ? "REVOKED"
        : "UNAVAILABLE";
    } catch {
      serverRefreshRevocation = "ERROR";
    }
  }

  let clearedCookieCount = 0;
  for (const cookie of SESSION_COOKIE_CLEAR_PLAN) {
    try {
      input.clearCookie(cookie);
      clearedCookieCount += 1;
    } catch {
      // Continue so a single adapter/path failure cannot strand the other
      // access, refresh or legacy credential in the browser.
    }
  }

  const localCookiesCleared =
    clearedCookieCount === SESSION_COOKIE_CLEAR_PLAN.length;
  const retryRequired =
    !localCookiesCleared ||
    serverRefreshRevocation === "UNAVAILABLE" ||
    serverRefreshRevocation === "ERROR";

  let state: SessionTerminationReceipt["state"] = "TERMINATED";
  if (!localCookiesCleared) state = "LOCAL_COOKIE_CLEAR_INCOMPLETE";
  else if (serverRefreshRevocation === "ERROR")
    state = "SERVER_REVOCATION_ERROR";
  else if (serverRefreshRevocation === "UNAVAILABLE")
    state = "SERVER_REVOCATION_UNAVAILABLE";

  return {
    state,
    localCookiesCleared,
    clearedCookieCount,
    serverRefreshRevocation,
    retryRequired,
  };
}
