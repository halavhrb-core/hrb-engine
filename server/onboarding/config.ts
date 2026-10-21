export const ONBOARDING_PAGE_PATHS = ["/", "/login", "/subscriber", "/activation", "/dashboard", "/onboarding.html"];

/** Validate before importing modules that capture database/session environment. */
export function readOnboardingConfig(env: Record<string, string | undefined>) {
  const databaseUrl = env.ONBOARDING_DATABASE_URL;
  if (!databaseUrl || env.HRB_ONBOARDING_ENV !== "isolated_preview") {
    throw new Error("DEDICATED_ONBOARDING_PREVIEW_CONFIGURATION_REQUIRED");
  }
  let database: URL;
  try { database = new URL(databaseUrl); }
  catch { throw new Error("DEDICATED_ONBOARDING_DATABASE_REQUIRED"); }
  if (!/^postgres(?:ql)?:$/.test(database.protocol) || !/onboarding|phase1|test|acceptance/.test(database.pathname)) {
    throw new Error("DEDICATED_ONBOARDING_DATABASE_REQUIRED");
  }
  const sessionSecret = env.ONBOARDING_SESSION_SECRET;
  if (!sessionSecret || sessionSecret.length < 32) {
    throw new Error("DEDICATED_ONBOARDING_SESSION_SECRET_REQUIRED");
  }
  if (env.JWT_SECRET && env.JWT_SECRET === sessionSecret) {
    throw new Error("ONBOARDING_SESSION_SECRET_REUSE_DENIED");
  }
  const port = Number(env.PORT || 3401);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error("INVALID_PORT");
  let publicUrl: URL;
  try { publicUrl = new URL(env.ONBOARDING_PUBLIC_ORIGIN || `http://127.0.0.1:${port}`); }
  catch { throw new Error("INVALID_ONBOARDING_PUBLIC_ORIGIN"); }
  if (publicUrl.username || publicUrl.password || publicUrl.pathname !== "/" || publicUrl.search || publicUrl.hash ||
      !(publicUrl.protocol === "https:" || (publicUrl.protocol === "http:" && ["127.0.0.1", "localhost"].includes(publicUrl.hostname)))) {
    throw new Error("INVALID_ONBOARDING_PUBLIC_ORIGIN");
  }
  return { databaseUrl, publicOrigin: publicUrl.origin, port, sessionSecret };
}
