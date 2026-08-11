export const ENV = {
  appId: process.env.VITE_APP_ID ?? "",
  cookieSecret: process.env.JWT_SECRET ?? "",
  databaseUrl: process.env.DATABASE_URL ?? "",
  oAuthServerUrl: process.env.OAUTH_SERVER_URL ?? "",
  ownerOpenId: process.env.OWNER_OPEN_ID ?? "",
  ownerMicrosoftEmails: (process.env.OWNER_MICROSOFT_EMAILS ?? "")
    .split(",")
    .map(value => value.trim().toLowerCase())
    .filter(Boolean),
  isProduction: process.env.NODE_ENV === "production",
  forgeApiUrl: process.env.BUILT_IN_FORGE_API_URL ?? "",
  forgeApiKey: process.env.BUILT_IN_FORGE_API_KEY ?? "",
  publicAppUrl: process.env.PUBLIC_APP_URL ?? "https://hrb.it.com",
  defaultTenantId: process.env.DEFAULT_TENANT_ID ?? "default",
  microsoftClientId: (process.env.MICROSOFT_CLIENT_ID ?? "").trim(),
  microsoftClientSecret: process.env.MICROSOFT_CLIENT_SECRET ?? "",
};
