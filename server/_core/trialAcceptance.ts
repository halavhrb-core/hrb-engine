import type { Request } from "express";
import { TRIAL_TERMS_VERSION } from "@shared/trialTerms";

export type TrialAcceptance = {
  accepted: true;
  version: typeof TRIAL_TERMS_VERSION;
  acceptedAt: string;
};

export const TRIAL_REQUIRED = {
  error: "TRIAL_TERMS_REQUIRED",
  message: "راجع شروط التجربة الحالية ووافق عليها قبل إنشاء الحساب.",
};

// Only the initiating same-origin request can record acceptance. OAuth callbacks
// use the receipt in the verified transaction, never callback query parameters.
export function captureTrialAcceptance(
  req: Pick<Request, "body" | "query" | "get">,
  viaQuery = false,
): TrialAcceptance | undefined {
  const site = req.get("sec-fetch-site");
  if ((viaQuery || site) && site !== "same-origin") return;
  if (!viaQuery && req.get("origin") !== "https://hrb.it.com") return;
  const input = viaQuery ? req.query : req.body;
  if (input?.termsVersion !== TRIAL_TERMS_VERSION ||
      input.termsAccepted !== (viaQuery ? "true" : true)) return;
  return { accepted: true, version: TRIAL_TERMS_VERSION, acceptedAt: new Date().toISOString() };
}

export function isTrialAcceptance(value: unknown): value is TrialAcceptance {
  const receipt = value as Partial<TrialAcceptance> | undefined;
  if (receipt?.accepted !== true || receipt.version !== TRIAL_TERMS_VERSION ||
      typeof receipt.acceptedAt !== "string") return false;
  const age = Date.now() - Date.parse(receipt.acceptedAt);
  return age >= -30_000 && age <= 10 * 60_000;
}
