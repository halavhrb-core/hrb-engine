import { getOperationalReadiness, type OperationalReadiness } from "./operationalReadiness";

/**
 * Claim data is intentionally a request shape, not proof of cover. It must not
 * be submitted to a carrier until a provider-specific adapter has been approved
 * and the policy verification receipt is current.
 */
export interface InsuranceClaim {
  shipmentId: string;
  policyId: string;
  coverageAmount: number;
  origin: string;
  destination: string;
  goodsDescription: string;
  vehiclePlate: string;
}

export function getInsuranceReadiness(): OperationalReadiness {
  return getOperationalReadiness("insurance");
}

/**
 * Safety gate. The old implementation logged “Would activate coverage”, which
 * could be mistaken for protection. This generic adapter never transmits claim
 * data and never returns a certificate; a contracted provider adapter must own
 * the request and write a verified receipt first.
 */
export async function activateCoverage(_claim: InsuranceClaim): Promise<{ success: boolean; certificateId?: string; error?: string }> {
  const readiness = getInsuranceReadiness();
  return {
    success: false,
    error: `INSURANCE_COVERAGE_BLOCKED:${readiness.reasonCode}`,
  };
}

/** No certificate can be considered active through the generic adapter. */
export async function verifyCoverage(_certificateId: string): Promise<{ active: boolean; expiresAt?: string }> {
  return { active: false };
}
