// Owner Microsoft addresses that may be linked to the platform-owner admin role.
//
// server/_core/microsoftOAuth.ts:128 and server/routers/msOAuth.ts read
// ENV.ownerMicrosoftEmails, and this module previously exposed only ownerOpenId.
// Reading the absent property and calling .includes() on undefined threw at
// runtime before the function reached its database lookup, so Microsoft sign-in
// failed even with a valid client secret. That is why fixing the secret alone
// never made sign-in work: two independent defects were stacked.
//
// The list is an optional supplement, empty by default. The authoritative check
// remains the query that follows it in microsoftOAuth.ts — an existing user whose
// role is admin and whose email matches — so ownership is proven by the database
// rather than asserted by a build-time constant. Addresses are normalised to
// lowercase because Microsoft returns preferred_username in inconsistent case.
function parseOwnerEmails(raw: string | undefined): readonly string[] {
  if (!raw) return [];
  return raw
    .split(",")
    .map(entry => entry.trim().toLowerCase())
    .filter(entry => entry.includes("@"));
}

export const ENV = {
  appId: process.env.VITE_APP_ID ?? "",
  cookieSecret: process.env.JWT_SECRET ?? "",
  databaseUrl: process.env.DATABASE_URL ?? "",
  oAuthServerUrl: process.env.OAUTH_SERVER_URL ?? "",
  ownerOpenId: process.env.OWNER_OPEN_ID ?? "",
  ownerMicrosoftEmails: parseOwnerEmails(process.env.OWNER_MICROSOFT_EMAILS),
  isProduction: process.env.NODE_ENV === "production",
  forgeApiUrl: process.env.BUILT_IN_FORGE_API_URL ?? "",
  forgeApiKey: process.env.BUILT_IN_FORGE_API_KEY ?? "",
  publicAppUrl: process.env.PUBLIC_APP_URL ?? "https://hrb.it.com",
  defaultTenantId: process.env.DEFAULT_TENANT_ID ?? "default",
  microsoftClientId: (process.env.MICROSOFT_CLIENT_ID ?? "").trim(),
  // The secret is read from the environment and is deliberately absent from the
  // oauth_providers table, which carries client_id, tenant_azure_id, redirect_uri
  // and the account-type flags but no secret column. Configuration is per tenant
  // in the database; the credential stays in the runtime environment.
  microsoftClientSecret: process.env.MICROSOFT_CLIENT_SECRET ?? "",
};
