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
