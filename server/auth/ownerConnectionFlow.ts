import { createHash, randomBytes } from "node:crypto";
import type { ownerConnectionStore, StoredGrant, OwnerGrant } from "./ownerConnectionStore";
import { ConnectionFailure, type OwnerProvider } from "./ownerProvider";

type Store = ReturnType<typeof ownerConnectionStore>;
type Link = { provider: OwnerProvider; store: Store };
type Selection = "mail" | "files";
type Attempt = { challenge: string; session: string; selected: string[]; version: string | null };
const hash = (value: string) => createHash("sha256").update(value).digest("base64url");
const random = () => randomBytes(32).toString("base64url");
const all: Selection[] = ["mail", "files"];
const invalid = () => new ConnectionFailure("invalid");
const secret = (value: unknown): value is string =>
  typeof value === "string" && /^[!-~]{1,16384}$/.test(value);
export const statePrefix = "elias1_";

export function selection(value: unknown): Selection[] {
  if (
    !Array.isArray(value) ||
    !value.length ||
    value.length > 2 ||
    new Set(value).size !== value.length ||
    value.some((s) => !all.includes(s))
  )
    throw invalid();
  return value;
}

export async function begin({ provider: p, store }: Link, services: Selection[], session: string) {
  const grant = await store.read();
  const selected = selection(services).map((s) => p.scopes[all.indexOf(s)]);
  // One owner account per provider. Adding a service cannot silently replace the first grant.
  if (grant?.scopes.some((s) => !selected.includes(s))) throw new ConnectionFailure("changed");
  const verifier = random();
  const state = statePrefix + random();
  const challenge = hash(verifier);
  const scope = [...selected, ...p.extraScopes].join(" ");
  const url = new URL(p.authorizationEndpoint);
  url.search = new URLSearchParams({
    client_id: p.clientId,
    response_type: "code",
    redirect_uri: p.redirectUri,
    scope,
    state,
    code_challenge: challenge,
    code_challenge_method: "S256",
    prompt: "consent",
    ...(p.id === "google"
      ? { access_type: "offline", include_granted_scopes: "false", hl: "ar" }
      : { response_mode: "query", ui_locales: "ar" }),
    ...(grant ? { login_hint: grant.email } : {}),
  }).toString();
  const version = grant?.bindingVersion ?? null;
  const attempt: Attempt = { challenge, session: hash(session), selected, version };
  if (!(await store.issueState(state, JSON.stringify(attempt), version)))
    throw new ConnectionFailure("changed");
  return { url: url.href, verifier };
}

// Form-encoded token POST only to a server-defined endpoint. Never forward provider errors.
async function exchange(
  p: OwnerProvider,
  requested: string[],
  params: Record<string, string>,
  prior?: StoredGrant,
): Promise<Omit<OwnerGrant, "email">> {
  const body = new URLSearchParams({ client_id: p.clientId, client_secret: p.clientSecret, ...params });
  if (p.id === "microsoft") body.set("scope", [...requested, ...p.extraScopes].join(" "));
  let response: Response, data;
  try {
    response = await fetch(p.tokenEndpoint, {
      method: "POST",
      body,
      redirect: "error",
      cache: "no-store",
      headers: { Accept: "application/json", "Content-Type": "application/x-www-form-urlencoded" },
      signal: AbortSignal.timeout(10500),
    });
    data = await response.json();
  } catch {
    throw new ConnectionFailure("temporary");
  }
  if (!response.ok || data?.error) {
    if (data?.error === "invalid_grant" || data?.error === "interaction_required")
      throw new ConnectionFailure("expired");
    if (data?.error === "invalid_client" || data?.error === "unauthorized_client")
      throw new ConnectionFailure("unavailable");
    throw new ConnectionFailure("temporary");
  }
  const accessToken = data?.access_token,
    refreshToken = data?.refresh_token ?? prior?.refreshToken;
  if (
    !secret(accessToken) ||
    !secret(refreshToken) ||
    typeof data.token_type !== "string" ||
    data.token_type.toLowerCase() !== "bearer" ||
    !Number.isSafeInteger(data.expires_in) ||
    data.expires_in < 60
  )
    throw invalid();
  const scopes =
    prior && data.scope === undefined
      ? prior.scopes
      : typeof data.scope === "string"
        ? p.normalizeScopes(data.scope)
        : [];
  if (
    !scopes.length ||
    scopes.some((s) => !requested.includes(s) || !p.scopes.includes(s)) ||
    (prior && prior.scopes.some((s) => !scopes.includes(s)))
  )
    throw invalid();
  return {
    accessToken,
    refreshToken,
    scopes,
    expiresAt: Date.now() + Math.min(data.expires_in, 86400) * 1000,
  };
}

async function verifiedEmail(p: OwnerProvider, grant: Omit<OwnerGrant, "email">, previous?: string) {
  const values = await Promise.all(grant.scopes.map((s) => p.profile(grant.accessToken, s)));
  const email = values[0];
  if (
    !email ||
    values.some((v) => v.toLowerCase() !== email.toLowerCase()) ||
    (previous && previous.toLowerCase() !== email.toLowerCase())
  )
    throw new ConnectionFailure("changed");
  return email;
}

export async function finish(
  { provider: p, store }: Link,
  state: string,
  verifier: string,
  code: unknown,
  denied: unknown,
  session: string,
) {
  if (!/^elias1_[\w-]{43}$/.test(state) || !/^[\w-]{43}$/.test(verifier)) throw invalid();
  const claim = random();
  const raw = await store.consumeState(state, claim);
  if (!raw) throw new ConnectionFailure("changed");
  const attempt: Attempt = JSON.parse(raw);
  if (hash(session) !== attempt.session) throw new ConnectionFailure("changed");
  if (hash(verifier) !== attempt.challenge) throw invalid();
  if (denied !== undefined) throw new ConnectionFailure(denied === "access_denied" ? "cancelled" : "blocked");
  if (!secret(code)) throw invalid();
  const previous = await store.read();
  if ((previous?.bindingVersion ?? null) !== attempt.version) throw new ConnectionFailure("changed");
  const tokens = await exchange(p, attempt.selected, {
    grant_type: "authorization_code",
    code,
    code_verifier: verifier,
    redirect_uri: p.redirectUri,
  });
  if (previous?.scopes.some((s) => !tokens.scopes.includes(s))) throw new ConnectionFailure("cancelled");
  const email = await verifiedEmail(p, tokens, previous?.email);
  if (!(await store.complete({ ...tokens, email }, attempt.version, claim)))
    throw new ConnectionFailure("changed");
  return tokens.scopes.length === attempt.selected.length ? "linked" : "partial";
}

const brief = (p: OwnerProvider, grant: StoredGrant) => ({
  email: grant.email,
  version: grant.bindingVersion,
  services: all.filter((_, index) => grant.scopes.includes(p.scopes[index])),
});

async function useGrant<T>(
  { provider: p, store }: Link,
  grant: StoredGrant,
  action: (g: StoredGrant) => Promise<T>,
): Promise<T> {
  if (!grant.scopes.length || grant.scopes.some((s) => !p.scopes.includes(s))) throw invalid();
  if (grant.expiresAt > Date.now() + 60000) {
    try {
      const result = await action(grant);
      if ((await store.read())?.bindingVersion !== grant.bindingVersion)
        throw new ConnectionFailure("changed");
      return result;
    } catch (e) {
      if (!(e instanceof ConnectionFailure && e.code === "expired")) throw e;
    }
  }
  const tokens = await exchange(
    p,
    grant.scopes,
    { grant_type: "refresh_token", refresh_token: grant.refreshToken },
    grant,
  ).catch(async (error: unknown) => {
    // A different tab may have rotated this refresh token while we waited.
    // Recheck the private revision before treating the consent as revoked.
    if (error instanceof ConnectionFailure && error.code === "expired" &&
        (await store.read())?.version !== grant.version)
      throw new ConnectionFailure("changed");
    throw error;
  });
  const email = await verifiedEmail(p, tokens, grant.email);
  if (!(await store.save({ ...tokens, email }, grant.version))) throw new ConnectionFailure("changed");
  const saved = await store.read();
  if (!saved || saved.bindingVersion !== grant.bindingVersion || saved.accessToken !== tokens.accessToken)
    throw new ConnectionFailure("changed");
  const result = await action(saved);
  if ((await store.read())?.bindingVersion !== saved.bindingVersion) throw new ConnectionFailure("changed");
  return result;
}

export async function status(link: Link) {
  const grant = await link.store.read();
  if (!grant) return { state: "disconnected" };
  const p = link.provider;
  try {
    return await useGrant(link, grant, async (current) => {
      if (current === grant) await verifiedEmail(p, current, current.email);
      return { state: "connected", ...brief(p, current) };
    });
  } catch (e) {
    const code = e instanceof ConnectionFailure ? e.code : "temporary";
    if (code === "changed" || (await link.store.read())?.bindingVersion !== grant.bindingVersion)
      return { state: "temporary" };
    return {
      state: code === "expired" ? "expired" : code === "blocked" ? "blocked" : "temporary",
      ...brief(p, grant),
    };
  }
}

export async function listItems(link: Link, service: Selection, query: string, version: string) {
  const grant = await link.store.read();
  if (grant && grant.bindingVersion !== version) throw new ConnectionFailure("changed");
  const scope = link.provider.scopes[all.indexOf(service)];
  if (!grant || !scope || !grant.scopes.includes(scope)) throw new ConnectionFailure("expired");
  return useGrant(link, grant, (current) => link.provider.list(current.accessToken, scope, query));
}

export async function disconnect(link: Pick<Link, "store">, version: string) {
  if (!(await link.store.remove(version))) throw new ConnectionFailure("changed");
  return { state: "disconnected" };
}
