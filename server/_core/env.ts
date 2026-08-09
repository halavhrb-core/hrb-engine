const readEnv = (key: string, fallback = "") => process.env[key] ?? fallback;

export const ENV = {
  appId: readEnv("VITE_APP_ID"),
  cookieSecret: readEnv("JWT_SECRET"),
  databaseUrl: readEnv("DATABASE_URL"),
  oAuthServerUrl: readEnv("OAUTH_SERVER_URL"),
  ownerOpenId: readEnv("OWNER_OPEN_ID"),
  isProduction: process.env.NODE_ENV === "production",
  forgeApiUrl: readEnv("BUILT_IN_FORGE_API_URL"),
  forgeApiKey: readEnv("BUILT_IN_FORGE_API_KEY"),
};

export const REQUIRED_PRODUCTION_ENV = ["DATABASE_URL", "JWT_SECRET", "APP_URL"] as const;

export function getMissingProductionEnv() {
  if (!ENV.isProduction) return [];
  return REQUIRED_PRODUCTION_ENV.filter(key => !readEnv(key));
}

export function assertProductionEnv() {
  const missing = getMissingProductionEnv();
  if (missing.length > 0) {
    throw new Error(`Missing required production environment variables: ${missing.join(", ")}`);
  }
}
