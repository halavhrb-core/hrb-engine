export const SOCIAL_ADAPTER_IDS = [
  "instagram",
  "tiktok",
  "snapchat",
  "telegram",
] as const;

export type SocialAdapterId = (typeof SOCIAL_ADAPTER_IDS)[number];
export type SocialPublishingMode = "DRAFT_ONLY";

export type SocialAdapterDefinition = {
  id: SocialAdapterId;
  authorizationMode: "OAUTH_CALLBACK" | "BOT_TOKEN";
  callbackRoute: string | null;
  accountIdentityProbe: "NOT_IMPLEMENTED" | "TELEGRAM_GET_ME";
  grantedScopeRead: boolean;
  refreshMode: "NOT_IMPLEMENTED" | "REVERIFY_IDENTITY";
  disconnectMode: "LOCAL_SECRET_DELETE_AND_PROVIDER_REVOCATION_REQUIRED";
  publishingMode: SocialPublishingMode;
};

export const SOCIAL_ADAPTERS: Readonly<Record<SocialAdapterId, SocialAdapterDefinition>> = {
  instagram: {
    id: "instagram",
    authorizationMode: "OAUTH_CALLBACK",
    callbackRoute: null,
    accountIdentityProbe: "NOT_IMPLEMENTED",
    grantedScopeRead: false,
    refreshMode: "NOT_IMPLEMENTED",
    disconnectMode: "LOCAL_SECRET_DELETE_AND_PROVIDER_REVOCATION_REQUIRED",
    publishingMode: "DRAFT_ONLY",
  },
  tiktok: {
    id: "tiktok",
    authorizationMode: "OAUTH_CALLBACK",
    callbackRoute: null,
    accountIdentityProbe: "NOT_IMPLEMENTED",
    grantedScopeRead: false,
    refreshMode: "NOT_IMPLEMENTED",
    disconnectMode: "LOCAL_SECRET_DELETE_AND_PROVIDER_REVOCATION_REQUIRED",
    publishingMode: "DRAFT_ONLY",
  },
  snapchat: {
    id: "snapchat",
    authorizationMode: "OAUTH_CALLBACK",
    callbackRoute: null,
    accountIdentityProbe: "NOT_IMPLEMENTED",
    grantedScopeRead: false,
    refreshMode: "NOT_IMPLEMENTED",
    disconnectMode: "LOCAL_SECRET_DELETE_AND_PROVIDER_REVOCATION_REQUIRED",
    publishingMode: "DRAFT_ONLY",
  },
  telegram: {
    id: "telegram",
    authorizationMode: "BOT_TOKEN",
    callbackRoute: null,
    accountIdentityProbe: "TELEGRAM_GET_ME",
    grantedScopeRead: false,
    refreshMode: "REVERIFY_IDENTITY",
    disconnectMode: "LOCAL_SECRET_DELETE_AND_PROVIDER_REVOCATION_REQUIRED",
    publishingMode: "DRAFT_ONLY",
  },
};

export function getSocialAdapter(id: string): SocialAdapterDefinition | undefined {
  return SOCIAL_ADAPTERS[id as SocialAdapterId];
}

const SOCIAL_RESTARTABLE_STATUSES = new Set([
  "NOT_CONFIGURED",
  "DISABLED",
  "AWAITING_AUTHORIZATION",
]);

/**
 * Decides whether a user action may open a provider handoff. A verified,
 * active or degraded durable row is deliberately not rewritten by
 * beginConnection, so reporting a new handoff for those states would be false.
 */
export function decideSocialConnectionStart(persistedStatus?: string | null) {
  const durableState = persistedStatus?.trim().toUpperCase() || "NOT_CONFIGURED";
  const started = SOCIAL_RESTARTABLE_STATUSES.has(durableState);
  return {
    started,
    state: started ? ("AWAITING_AUTHORIZATION" as const) : durableState,
    alreadyEstablished:
      durableState === "AUTH_VERIFIED" || durableState === "ACTIVE",
  };
}

/**
 * A provider proof may take seconds. A completed local disconnect during that
 * time must invalidate the in-flight result instead of letting it restore a
 * deleted credential. Only the explicitly armed handoff state may commit a
 * social credential.
 */
export function canCommitSocialCredential(persistedStatus?: string | null) {
  return persistedStatus?.trim().toUpperCase() === "AWAITING_AUTHORIZATION";
}

/**
 * The provider response is not the durable result. If the exact credential was
 * replaced or deleted before the conditional database update, report a stale
 * authorization rather than a false successful verification.
 */
export function finalizeCredentialVerification<
  T extends { verified: boolean; code: string },
>(proof: T, persisted: boolean) {
  return persisted
    ? { ...proof, syncVerified: false as const }
    : {
        verified: false as const,
        code: "STALE_AUTHORIZATION" as const,
        syncVerified: false as const,
      };
}

export function projectSocialAdapterState(input: {
  id: SocialAdapterId;
  persistedStatus?: string | null;
  lastCheckResult?: string | null;
}) {
  const adapter = SOCIAL_ADAPTERS[input.id];
  const telegramIdentityVerified =
    adapter.accountIdentityProbe === "TELEGRAM_GET_ME" &&
    input.persistedStatus === "AUTH_VERIFIED" &&
    input.lastCheckResult === "AUTH_OK_NO_SYNC";
  const handoffStarted = input.persistedStatus === "AWAITING_AUTHORIZATION";
  return {
    id: adapter.id,
    state: telegramIdentityVerified
      ? ("IDENTITY_VERIFIED_SYNC_UNTESTED" as const)
      : handoffStarted
        ? ("AWAITING_AUTHORIZATION" as const)
        : input.persistedStatus === "DISABLED"
          ? ("DISCONNECTED_LOCAL" as const)
          : ("NOT_CONNECTED" as const),
    canClaimConnected: telegramIdentityVerified,
    canRefresh: telegramIdentityVerified && adapter.refreshMode === "REVERIFY_IDENTITY",
    canDisconnect: Boolean(input.persistedStatus && input.persistedStatus !== "NOT_CONFIGURED"),
    canPublish: false as const,
    publishingMode: adapter.publishingMode,
    callbackImplemented: adapter.callbackRoute !== null,
    identityReadImplemented: adapter.accountIdentityProbe !== "NOT_IMPLEMENTED",
    grantedScopeReadImplemented: adapter.grantedScopeRead,
    providerRevocationVerified: false as const,
  };
}

