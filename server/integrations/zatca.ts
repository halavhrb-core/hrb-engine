/**
 * ZATCA (فاتورة) integration boundary.
 *
 * No invoice is sent until the organization supplies and validates the official
 * ZATCA endpoint, credential and certificate through an approved production
 * activation process. The adapter intentionally returns an explicit status
 * rather than logging invoice contents or simulating a clearance response.
 */

export interface ZatcaInvoice {
  invoiceNumber: string;
  issueDate: string;
  totalAmount: number;
  vatAmount: number;
  buyerName: string;
  buyerVatNumber: string;
  items: { description: string; quantity: number; unitPrice: number; vatRate: number }[];
}

export type ZatcaReadiness =
  | { ready: false; code: "ZATCA_NOT_CONFIGURED"; missing: string[] }
  | { ready: true; code: "ZATCA_TRANSMISSION_NOT_IMPLEMENTED"; missing: [] };

/** Reports only activation readiness; it never returns a credential or certificate path. */
export function getZatcaReadiness(environment: NodeJS.ProcessEnv = process.env): ZatcaReadiness {
  const required = [
    ["ZATCA_API_URL", environment.ZATCA_API_URL],
    ["ZATCA_API_KEY", environment.ZATCA_API_KEY],
    ["ZATCA_CERT_PATH", environment.ZATCA_CERT_PATH],
  ] as const;
  const missing = required.filter(([, value]) => !value?.trim()).map(([name]) => name);

  if (missing.length > 0) return { ready: false, code: "ZATCA_NOT_CONFIGURED", missing };
  return { ready: true, code: "ZATCA_TRANSMISSION_NOT_IMPLEMENTED", missing: [] };
}

export async function submitInvoice(_invoice: ZatcaInvoice): Promise<{ success: false; error: ZatcaReadiness["code"] }> {
  // Fail closed. This module must never claim clearance, UUID issuance, or a
  // successful transmission without a real signed ZATCA implementation.
  return { success: false, error: getZatcaReadiness().code };
}

export async function validateInvoice(_uuid: string): Promise<{ valid: false; status: ZatcaReadiness["code"] }> {
  // Validation cannot be represented as successful before the official client
  // and certificate flow are implemented and independently verified.
  return { valid: false, status: getZatcaReadiness().code };
}
