import { RequestFailure } from "./eliasAccountsApi.ts";

type Profile = {
  state: "connected" | "expired" | "blocked" | "temporary" | "disconnected" | "unavailable";
  displayName?: string;
  version?: string;
};

function invalid(): never {
  throw new RequestFailure("temporary");
}
export function snapProfile(raw: Profile): Profile {
  if (!raw || !["connected", "disconnected", "temporary", "blocked", "expired"].includes(raw.state))
    return invalid();
  if (raw.state === "disconnected") return { state: "disconnected" };
  if (raw.state === "temporary" && !raw.version) return { state: "temporary" };
  const { state, version, displayName } = raw;
  if (typeof version !== "string" || !/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(version))
    return invalid();
  if (state !== "connected") return { state, version };
  if (
    typeof displayName !== "string" ||
    !displayName.trim() ||
    displayName.length > 128 ||
    /[\p{Cc}\p{Cs}\p{Bidi_Control}\u2028\u2029]/u.test(displayName)
  )
    return invalid();
  return { state, version, displayName: displayName.trim() };
}

// A static login link cannot substitute for the one-time server transaction.
export function snapConsentPage(raw: unknown): string {
  if (typeof raw !== "string" || raw.length > 4096) return invalid();
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return invalid();
  }
  const q = url.searchParams;
  const allowed = [
    "client_id",
    "redirect_uri",
    "response_type",
    "state",
    "code_challenge",
    "code_challenge_method",
    "scope",
  ];
  const scopes = (q.get("scope") || "").split(" ");
  if (
    url.origin !== "https://accounts.snapchat.com" ||
    url.pathname !== "/accounts/oauth2/auth" ||
    url.username ||
    url.password ||
    url.hash ||
    [...q.keys()].length !== allowed.length ||
    allowed.some((k) => q.getAll(k).length !== 1) ||
    !/^[!-~]{1,512}$/.test(q.get("client_id") ?? "") ||
    q.get("redirect_uri") !== "https://hrb.it.com/api/auth/owner/snapchat/callback" ||
    q.get("response_type") !== "code" ||
    !/^elias1_[\w-]{43}$/.test(q.get("state") ?? "") ||
    !/^[\w-]{43}$/.test(q.get("code_challenge") ?? "") ||
    q.get("code_challenge_method") !== "S256" ||
    scopes.length !== 2 ||
    !["external_id", "display_name"].every((k) =>
      scopes.includes("https://auth.snapchat.com/oauth2/api/user." + k),
    )
  )
    return invalid();
  return url.href;
}
export type { Profile };
