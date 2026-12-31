import { createHash, randomBytes } from "node:crypto";
import type { ownerConnectionStore, StoredGrant } from "./ownerConnectionStore";
import { ConnectionFailure } from "./ownerProvider";
import type { ownerSnap } from "./ownerSnap";

type Provider = NonNullable<ReturnType<typeof ownerSnap>>;
type Link = { provider: Provider; store: ReturnType<typeof ownerConnectionStore> };
type Tokens = Awaited<ReturnType<Provider["exchange"]>>;
type Attempt = { challenge: string; session: string; scopes: readonly string[]; binding: string | null };
type SnapStatus = {
  state: "connected" | "disconnected" | "temporary" | "expired" | "blocked";
  displayName?: string;
  version?: string;
};

const hash = (s: string) => createHash("sha256").update(s).digest("base64url");
const random = () => randomBytes(32).toString("base64url");
const changed = () => new ConnectionFailure("changed");
const invalid = () => new ConnectionFailure("invalid");
const validSubject = (s: unknown): s is string => typeof s === "string" && /^[!-~]{1,256}$/.test(s);

function requireBusiness() {
  if (process.env.HRB_APP_SCOPE !== "business") throw new ConnectionFailure("unavailable");
}

// Never apply a grant or an outstanding consent to a different permission set.
function sameScopes(provider: Provider, scopes: readonly string[]) {
  return (
    Array.isArray(scopes) &&
    scopes.length > 0 &&
    scopes.length === provider.scopes.length &&
    new Set(scopes).size === scopes.length &&
    provider.scopes.every((s) => scopes.includes(s))
  );
}

function checkStored(provider: Provider, grant: StoredGrant) {
  if (grant.email !== "" || !validSubject(grant.subject) || !sameScopes(provider, grant.scopes))
    throw new ConnectionFailure("blocked");
}

export async function beginSnap({ provider, store }: Link, session: string) {
  requireBusiness();
  if (!session || !sameScopes(provider, provider.scopes)) throw invalid();
  const prior = await store.read();
  if (prior) checkStored(provider, prior);
  const state = "elias1_" + random();
  const verifier = random();
  const challenge = hash(verifier);
  const binding = prior?.bindingVersion ?? null;
  const pending: Attempt = { challenge, session: hash(session), scopes: provider.scopes, binding };
  const url = provider.authorize(state, challenge);
  if (!(await store.issueState(state, JSON.stringify(pending), binding))) throw changed();
  return { url, verifier };
}

// Only persist the stable app-specific subject. A display name can change between visits.
function snapGrant(provider: Provider, tokens: Tokens, subject: string) {
  return {
    email: "",
    subject,
    scopes: [...provider.scopes],
    accessToken: tokens.accessToken,
    refreshToken: tokens.refreshToken,
    expiresAt: tokens.expiresAt,
  };
}

export async function finishSnap(
  { provider, store }: Link,
  state: string,
  verifier: string,
  code: unknown,
  denied: unknown,
  session: string,
): Promise<"linked"> {
  requireBusiness();
  if (
    !session ||
    typeof state !== "string" ||
    !/^elias1_[\w-]{43}$/.test(state) ||
    typeof verifier !== "string" ||
    !/^[\w-]{43}$/.test(verifier)
  )
    throw invalid();
  const claim = random();
  const raw = await store.consumeState(state, claim);
  if (!raw) throw changed();
  const pending: Attempt = JSON.parse(raw);
  if (hash(session) !== pending.session || !sameScopes(provider, pending.scopes)) throw changed();
  if (hash(verifier) !== pending.challenge) throw invalid();
  if (denied !== undefined) throw new ConnectionFailure(denied === "access_denied" ? "cancelled" : "blocked");
  if (typeof code !== "string" || !/^[!-~]{1,16384}$/.test(code)) throw invalid();
  const prior = await store.read();
  if ((prior?.bindingVersion ?? null) !== pending.binding) throw changed();
  if (prior) checkStored(provider, prior);
  const tokens = await provider.exchange(code, verifier);
  const { subject } = await provider.profile(tokens.accessToken);
  if (!validSubject(subject)) throw invalid();
  if (prior && prior.subject !== subject) throw changed();
  if (!(await store.complete(snapGrant(provider, tokens, subject), pending.binding, claim))) throw changed();
  return "linked";
}

export async function snapStatus({ provider, store }: Link): Promise<SnapStatus> {
  requireBusiness();
  const grant = await store.read();
  if (!grant) return { state: "disconnected" };
  const version = grant.bindingVersion;
  try {
    checkStored(provider, grant);
    let profile;
    if (grant.expiresAt > Date.now() + 60_000) {
      try {
        profile = await provider.profile(grant.accessToken);
      } catch (e) {
        if (!(e instanceof ConnectionFailure && e.code === "expired")) throw e;
      }
    }
    if (!profile) {
      const tokens = await provider.refresh(grant.refreshToken);
      profile = await provider.profile(tokens.accessToken);
      if (profile.subject !== grant.subject) throw new ConnectionFailure("blocked");
      const next = snapGrant(provider, tokens, profile.subject);
      if (!(await store.save(next, grant.version))) throw changed();
      const saved = await store.read();
      if (saved?.bindingVersion !== version || saved.accessToken !== tokens.accessToken) throw changed();
    } else {
      if (profile.subject !== grant.subject) throw new ConnectionFailure("blocked");
      if ((await store.read())?.version !== grant.version) throw changed();
    }
    return { state: "connected", displayName: profile.displayName, version };
  } catch (e) {
    // Another tab may have rotated credentials, disconnected, or started a new binding.
    if ((await store.read())?.version !== grant.version) return { state: "temporary" };
    const code = e instanceof ConnectionFailure ? e.code : "temporary";
    return { state: code === "expired" || code === "blocked" ? code : "temporary", version };
  }
}
