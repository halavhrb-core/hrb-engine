import { ConnectionFailure } from "./ownerProvider";

// Personal Login Kit only. Ads and Public Profile API use different OAuth clients.
// https://developers.snap.com/snap-kit/login-kit/overview
const oauth = "https://accounts.snapchat.com/accounts/oauth2";
const callback = "https://hrb.it.com/api/auth/owner/snapchat/callback";
const userScope = "https://auth.snapchat.com/oauth2/api/user";
const scopes = [userScope + ".external_id", userScope + ".display_name"];
const invalid = () => new ConnectionFailure("invalid");
const secret = (value: unknown): value is string =>
  typeof value === "string" && /^[!-~]{1,16384}$/.test(value);
type Row = Record<string, unknown>;
const row = (value: unknown): value is Row => !!value && typeof value === "object" && !Array.isArray(value);

// Snapchat's reference implementation uses a GET with a fixed GraphQL selection.
// https://github.com/Snapchat/passport-snapchat/blob/main/src/strategy.ts
const me = "https://kit.snapchat.com/v1/me?query=" + encodeURIComponent("{me{externalId displayName}}");

async function request(input: URLSearchParams | string): Promise<Row> {
  const profile = typeof input === "string";
  try {
    const response = await fetch(profile ? me : oauth + "/token", {
      credentials: "omit",
      cache: "no-store",
      redirect: "error",
      referrerPolicy: "no-referrer",
      signal: AbortSignal.timeout(8500),
      ...(profile
        ? { method: "GET", headers: { Accept: "application/json", Authorization: "Bearer " + input } }
        : {
            method: "POST",
            body: input,
            headers: { Accept: "application/json", "Content-Type": "application/x-www-form-urlencoded" },
          }),
    });
    if (response.status === 401) throw new ConnectionFailure(profile ? "expired" : "unavailable");
    if (response.status === 403) throw new ConnectionFailure("blocked");
    if (!response.ok && response.status !== 400) throw new ConnectionFailure("temporary");
    if (!/^application\/json(?:\s*;|$)/i.test(response.headers.get("content-type") ?? "")) throw invalid();
    const data: unknown = await response.json();
    if (!row(data)) throw invalid();
    if (data.error === "invalid_grant" || data.error === "invalid_token")
      throw new ConnectionFailure("expired");
    if (data.error === "invalid_client" || data.error === "unauthorized_client")
      throw new ConnectionFailure("unavailable");
    if (data.error === "invalid_scope" || data.error === "access_denied")
      throw new ConnectionFailure("blocked");
    if (!response.ok || data.error || data.errors) throw invalid();
    return data;
  } catch (error) {
    // Do not propagate provider messages, URLs, authorization codes or tokens.
    throw error instanceof ConnectionFailure ? error : new ConnectionFailure("temporary");
  }
}

async function profile(accessToken: string) {
  if (!secret(accessToken)) throw invalid();
  const result = await request(accessToken);
  if (!row(result.data) || !row(result.data.me)) throw invalid();
  const { externalId: subject, displayName } = result.data.me;
  if (
    typeof subject !== "string" ||
    !/^[!-~]{1,256}$/.test(subject) ||
    typeof displayName !== "string" ||
    !displayName.trim() ||
    displayName.length > 128 ||
    /[\p{Cc}\p{Cs}\p{Bidi_Control}\u2028\u2029]/u.test(displayName)
  )
    throw invalid();
  return { subject, displayName: displayName.trim() };
}

export function ownerSnap() {
  const clientId = process.env.HRB_OWNER_SNAP_CLIENT_ID?.trim();
  const clientSecret = process.env.HRB_OWNER_SNAP_CLIENT_SECRET?.trim();
  if (
    process.env.HRB_APP_SCOPE !== "business" ||
    !secret(clientId) ||
    clientId.length > 512 ||
    !secret(clientSecret)
  )
    return null;

  const tokens = async (grant: Record<string, string>) => {
    const data = await request(
      new URLSearchParams({ client_id: clientId, client_secret: clientSecret, ...grant }),
    );
    const accessToken = data.access_token;
    const refreshToken = data.refresh_token === undefined ? grant.refresh_token : data.refresh_token;
    const ttl = data.expires_in;
    if (
      !secret(accessToken) ||
      !secret(refreshToken) ||
      (data.token_type !== undefined &&
        (typeof data.token_type !== "string" || !/^bearer$/i.test(data.token_type))) ||
      typeof ttl !== "number" ||
      !Number.isSafeInteger(ttl) ||
      ttl < 60
    )
      throw invalid();
    // Snap also documents a single "user" response scope. The caller verifies
    // both profile fields before storing a grant, including on token rotation.
    if (data.scope !== undefined && data.scope !== userScope) {
      const granted = new Set(typeof data.scope === "string" ? data.scope.trim().split(/\s+/) : []);
      if (granted.size !== scopes.length || !scopes.every((scope) => granted.has(scope)))
        throw new ConnectionFailure("blocked");
    }
    return { accessToken, refreshToken, expiresAt: Date.now() + Math.min(ttl, 3600) * 1000 };
  };

  return {
    clientId,
    scopes: [...scopes],
    authorize(state: string, challenge: string) {
      if (
        !secret(state) ||
        !/^[\w.~-]{32,128}$/.test(state) ||
        !secret(challenge) ||
        !/^[\w-]{43}$/.test(challenge)
      )
        throw invalid();
      const params = new URLSearchParams({
        client_id: clientId,
        redirect_uri: callback,
        response_type: "code",
        scope: scopes.join(" "),
        state,
        code_challenge: challenge,
        code_challenge_method: "S256",
      });
      return oauth + "/auth?" + params;
    },
    async exchange(code: string, verifier: string) {
      if (!secret(code) || !secret(verifier) || !/^[\w.~-]{43,128}$/.test(verifier)) throw invalid();
      return tokens({
        grant_type: "authorization_code",
        code,
        code_verifier: verifier,
        redirect_uri: callback,
      });
    },
    async refresh(refreshToken: string) {
      if (!secret(refreshToken)) throw invalid();
      return tokens({ grant_type: "refresh_token", refresh_token: refreshToken });
    },
    profile,
  };
}
