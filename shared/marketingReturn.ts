/**
 * A marketing selection is navigation intent, never proof of a subscription,
 * tenant membership, permission, or legal-data admission.
 *
 * Keep this allowlist aligned with the six public cards in LandingPage.
 * Restricting it to real guarded application routes prevents open redirects
 * and accidental navigation into auth, owner, or API surfaces.
 */
export const MARKETING_SERVICE_PATHS = [
  "/sectors/manufacturing",
  "/retail",
  "/sectors/agriculture",
  "/monitoring/cameras",
  "/logistics/tracking",
  "/automation-center",
] as const;

const VALIDATION_ORIGIN = "https://marketing-return.hrb.invalid";

export function marketingServiceTarget(value: unknown): string | null {
  if (
    typeof value !== "string" ||
    value.length > 2048 ||
    !value.startsWith("/") ||
    value.startsWith("//") ||
    /[\\\u0000-\u001f\u007f]/.test(value)
  ) return null;

  try {
    const url = new URL(value, VALIDATION_ORIGIN);
    if (
      url.origin !== VALIDATION_ORIGIN ||
      !MARKETING_SERVICE_PATHS.some(path => path === url.pathname)
    ) return null;
    return `${url.pathname}${url.search}${url.hash}`;
  } catch {
    return null;
  }
}

/** Respect specific server decisions, including platform-owner routing. */
export function postAuthMarketingPath(serverTarget: string, requestedNext: unknown): string {
  const next = marketingServiceTarget(requestedNext);
  if (!next) return serverTarget;

  // New tenants must finish the server-verified onboarding/admission journey.
  // /subscriber is an authenticated gate; it never grants module access.
  if (serverTarget === "/subscriber") {
    return `/subscriber?next=${encodeURIComponent(next)}`;
  }

  // /admin is the ordinary tenant-admin shell, not the platform-owner shell.
  // RouteGuard and tenant admission remain authoritative for the deep link.
  if (serverTarget === "/dashboard" || serverTarget === "/admin") return next;
  return serverTarget;
}
