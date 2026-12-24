import type { Request } from "express";
import { TRIAL_TERMS_VERSION } from "@shared/trialTerms";
import { INDIVIDUAL_TERMS_VERSION, isProfession, PROFESSIONS, type Profession } from "@shared/individualAccount";

export type TrialAcceptance = { accepted: true; acceptedAt: string } & (
  | { version: typeof TRIAL_TERMS_VERSION; accountType?: "business"; profession?: never }
  | { version: typeof INDIVIDUAL_TERMS_VERSION; accountType: "individual"; profession: Profession }
);

export const TRIAL_REQUIRED = {
  error: "TRIAL_TERMS_REQUIRED",
  message: "راجع شروط التجربة الحالية ووافق عليها قبل إنشاء الحساب.",
};

type ProfileFields = { accountType?: unknown; profession?: unknown; businessName?: unknown };

function isBusiness(input: ProfileFields) {
  return (input.accountType === undefined || input.accountType === "business") && input.profession === undefined;
}

export function personalWorkspace(profession: Profession) {
  return "مساحة شخصية · " + PROFESSIONS[profession];
}

// tenants.name is the workspace display name. It is not a registered company.
export function signupWorkspaceName(input: ProfileFields | undefined): unknown {
  if (!input) return null;
  if (isBusiness(input)) return input.businessName;
  if (input.accountType !== "individual" || input.businessName !== undefined || !isProfession(input.profession)) return null;
  return personalWorkspace(input.profession);
}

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
  if (input?.termsAccepted !== (viaQuery ? "true" : true)) return;
  const acceptedAt = new Date().toISOString();
  if (input.accountType === "individual") {
    if (input.termsVersion !== INDIVIDUAL_TERMS_VERSION || input.businessName !== undefined ||
        !isProfession(input.profession)) return;
    return { accepted: true, version: INDIVIDUAL_TERMS_VERSION, acceptedAt,
      accountType: "individual", profession: input.profession };
  }
  if (!isBusiness(input) || input.termsVersion !== TRIAL_TERMS_VERSION) return;
  return { accepted: true, version: TRIAL_TERMS_VERSION, acceptedAt };
}

export function isTrialAcceptance(value: unknown): value is TrialAcceptance {
  const receipt = value as Partial<TrialAcceptance> | undefined;
  if (receipt?.accepted !== true || typeof receipt.acceptedAt !== "string") return false;
  if (receipt.version === INDIVIDUAL_TERMS_VERSION) {
    if (receipt.accountType !== "individual" || !isProfession(receipt.profession)) return false;
  } else if (receipt.version !== TRIAL_TERMS_VERSION || !isBusiness(receipt)) return false;
  const age = Date.now() - Date.parse(receipt.acceptedAt);
  return age >= -30_000 && age <= 10 * 60_000;
}
