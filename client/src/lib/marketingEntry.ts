import { safeEntryRedirect } from "@/lib/authEntry";
import { postAuthMarketingPath } from "@shared/marketingReturn";

/**
 * Client-side continuation for email/password/OTP sign-in. A brand-new tenant
 * retains the selection via /subscriber but must complete verified onboarding
 * before entering a guarded module. Server-specific owner routes always win.
 */
export function resolveMarketingReturnTarget(
  serverRedirect: unknown,
  requestedNext: unknown,
  origin: string,
): string {
  const serverTarget = safeEntryRedirect(serverRedirect, origin, "/dashboard");
  return postAuthMarketingPath(serverTarget, requestedNext);
}
