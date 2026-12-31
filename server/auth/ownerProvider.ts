export type ProviderName = "google" | "microsoft";
export type OwnerItem = { id: string; title: string; detail: string; text: string };
export type OwnerProvider = {
  id: ProviderName;
  clientId: string;
  clientSecret: string;
  authorizationEndpoint: string;
  tokenEndpoint: string;
  redirectUri: string;
  scopes: readonly [string, string];
  extraScopes: string[];
  normalizeScopes: (scope: string) => string[];
  profile: (token: string, scope: string) => Promise<string>;
  list: (token: string, scope: string, query: string) => Promise<OwnerItem[]>;
};

export class ConnectionFailure extends Error {
  readonly code: "expired" | "blocked" | "temporary" | "invalid" | "changed" | "cancelled" | "unavailable";
  constructor(code: ConnectionFailure["code"]) {
    super(code);
    this.code = code;
  }
}

// Only fixed Google and Graph endpoints. Response bodies, URLs and tokens never enter logs.
export async function providerGet(url: URL, token: string): Promise<Record<string, any>> {
  if (
    !["https://www.googleapis.com", "https://gmail.googleapis.com", "https://graph.microsoft.com"].includes(
      url.origin,
    ) ||
    url.username ||
    url.password
  )
    throw new ConnectionFailure("invalid");
  try {
    const response = await fetch(url, {
      method: "GET",
      credentials: "omit",
      cache: "no-store",
      referrerPolicy: "no-referrer",
      redirect: "error",
      signal: AbortSignal.timeout(8500),
      headers: { Authorization: "Bearer " + token, Accept: "application/json" },
    });
    if (response.status === 401) throw new ConnectionFailure("expired");
    if (response.status === 403) throw new ConnectionFailure("blocked");
    if (!response.ok) throw new ConnectionFailure("temporary");
    if (!/^application\/json(?:;|$)/i.test(response.headers.get("content-type") ?? ""))
      throw new ConnectionFailure("invalid");
    const result = await response.json();
    if (!result || typeof result !== "object" || Array.isArray(result) || result.error)
      throw new ConnectionFailure("invalid");
    return result;
  } catch (e) {
    throw e instanceof ConnectionFailure ? e : new ConnectionFailure("temporary");
  }
}
