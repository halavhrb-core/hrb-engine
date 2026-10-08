import { safeEntryRedirect } from "@/lib/authEntry";

/**
 * Continue a visitor's HRB marketing journey after authentication.
 * The backend still owns all onboarding and RBAC redirects; only its generic
 * dashboard fallback may be replaced with a same-origin, guarded deep link.
 * This never grants module access: RouteGuard remains the authority.
 */
export function resolveMarketingReturnTarget(
  serverRedirect: unknown,
  requestedNext: unknown,
  origin: string,
): string {
  const serverTarget = safeEntryRedirect(serverRedirect, origin, "/dashboard");
  if (serverTarget !== "/dashboard" || typeof requestedNext !== "string") {
    return serverTarget;
  }

  const next = safeEntryRedirect(requestedNext, origin, "/dashboard");
  if (next === "/dashboard") return serverTarget;

  // Don't bounce back into sign-in, signup or backend API endpoints.
  if (/^\/(?:login|api)(?:\/|\?|#|$)/i.test(next)) {
    return serverTarget;
  }
  return next;
}
