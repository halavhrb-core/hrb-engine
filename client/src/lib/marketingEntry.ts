import { safeEntryRedirect } from "@/lib/authEntry";
import { isCustomerLoginDefault } from "./eliasEntry";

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
  if (isCustomerLoginDefault(import.meta.env.VITE_HRB_APP_SCOPE, serverRedirect, requestedNext)) return "/";
  const serverTarget = safeEntryRedirect(serverRedirect, origin, "/dashboard");
  // Normalizing a path can expose a second leading slash. Never pass such a
  // value to location.assign, which would treat it as a different host.
  if (serverTarget.startsWith("//")) return "/dashboard";
  if (serverTarget !== "/dashboard" || typeof requestedNext !== "string") {
    return serverTarget;
  }

  const next = safeEntryRedirect(requestedNext, origin, "/dashboard");
  if (next.startsWith("//") || next === "/dashboard") return serverTarget;

  // Don't bounce back into sign-in, signup or backend API endpoints.
  if (/^\/(?:login|api)(?:\/|\?|#|$)/i.test(next)) {
    return serverTarget;
  }
  return next;
}
