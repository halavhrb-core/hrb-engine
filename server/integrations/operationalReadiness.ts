import { z } from "zod";

export type OperationalConnectorId = "gps" | "insurance";
export type AdmissionState = "BLOCKED" | "PREPARED" | "VERIFIED";

export interface OperationalReadiness {
  connector: OperationalConnectorId;
  admissionState: AdmissionState;
  canAcceptOperationalData: boolean;
  canClaimLiveService: boolean;
  reasonCode:
    | "MISSING_CONFIGURATION"
    | "UNSUPPORTED_PROVIDER_CONTRACT"
    | "AWAITING_PROVIDER_VERIFICATION"
    | "VERIFIED";
  /** Internal diagnostic references. Never return this to a tenant-facing screen. */
  missing: readonly string[];
  /** Human-safe next action with no secret or environment reference. */
  nextRequirementAr: string;
}

export type ProjectedOperationalReadiness = Pick<
  OperationalReadiness,
  "connector" | "admissionState" | "canAcceptOperationalData" | "canClaimLiveService" | "reasonCode" | "nextRequirementAr"
>;

const providerUrl = z.string().url().refine(value => {
  const parsed = new URL(value);
  const host = parsed.hostname.toLowerCase();
  // لا تسمح إعدادات مزود خارجي بأن تتحول إلى طلبات داخلية أو محلية.
  return parsed.protocol === "https:"
    && host !== "localhost"
    && host !== "127.0.0.1"
    && host !== "::1"
    && !host.endsWith(".local");
});

function configured(name: string): boolean {
  return Boolean(process.env[name]?.trim());
}

function validExternalUrl(value: string | undefined): boolean {
  if (!value) return false;
  return providerUrl.safeParse(value).success;
}

/**
 * The platform deliberately has no generic insurance/GPS request shape: every
 * provider uses a different contract. A URL and a key alone never authorize HRB
 * to claim tracking or coverage. A provider-specific adapter must create a
 * VERIFIED receipt before data admission can be turned on.
 */
export function getOperationalReadiness(connector: OperationalConnectorId): OperationalReadiness {
  if (connector === "gps") {
    const missing = [
      !configured("GPS_PROVIDER_URL") && "GPS_PROVIDER_URL",
      !configured("GPS_API_KEY") && "GPS_API_KEY",
    ].filter(Boolean) as string[];

    if (missing.length > 0 || !validExternalUrl(process.env.GPS_PROVIDER_URL)) {
      return {
        connector,
        admissionState: "BLOCKED",
        canAcceptOperationalData: false,
        canClaimLiveService: false,
        reasonCode: "MISSING_CONFIGURATION",
        missing: missing.length > 0 ? missing : ["GPS_PROVIDER_URL must be HTTPS and external"],
        nextRequirementAr: "إضافة مزود GPS متعاقد إليه والتحقق من الاتصال الخادمي.",
      };
    }

    return {
      connector,
      admissionState: "PREPARED",
      canAcceptOperationalData: false,
      canClaimLiveService: false,
      reasonCode: "UNSUPPORTED_PROVIDER_CONTRACT",
      missing: ["Approved GPS provider adapter and signed health receipt"],
      nextRequirementAr: "اعتماد موصل مزود GPS وإكمال فحص خادمي موثق قبل استقبال المواقع.",
    };
  }

  const missing = [
    !configured("INSURANCE_PROVIDER_URL") && "INSURANCE_PROVIDER_URL",
    !configured("INSURANCE_API_KEY") && "INSURANCE_API_KEY",
    !configured("INSURANCE_POLICY_ID") && "INSURANCE_POLICY_ID",
  ].filter(Boolean) as string[];

  if (missing.length > 0 || !validExternalUrl(process.env.INSURANCE_PROVIDER_URL)) {
    return {
      connector,
      admissionState: "BLOCKED",
      canAcceptOperationalData: false,
      canClaimLiveService: false,
      reasonCode: "MISSING_CONFIGURATION",
      missing: missing.length > 0 ? missing : ["INSURANCE_PROVIDER_URL must be HTTPS and external"],
      nextRequirementAr: "إضافة شركة تأمين متعاقد إليها وبيانات الوثيقة عبر القناة المحمية.",
    };
  }

  return {
    connector,
    admissionState: "PREPARED",
    canAcceptOperationalData: false,
    canClaimLiveService: false,
    reasonCode: "UNSUPPORTED_PROVIDER_CONTRACT",
    missing: ["Approved insurer adapter and verified policy receipt"],
    nextRequirementAr: "اعتماد موصل شركة التأمين والتحقق من الوثيقة قبل أي تغطية أو مطالبة.",
  };
}

/** Removes diagnostic references before the tenant-facing tRPC boundary. */
export function projectOperationalReadiness(readiness: OperationalReadiness): ProjectedOperationalReadiness {
  const { missing: _missing, ...safe } = readiness;
  return safe;
}

export function assertOperationalDataAdmission(connector: OperationalConnectorId): void {
  const readiness = getOperationalReadiness(connector);
  if (!readiness.canAcceptOperationalData) {
    throw new Error(`${connector.toUpperCase()}_DATA_ADMISSION_BLOCKED:${readiness.reasonCode}`);
  }
}

export const __operationalReadinessTestOnly = { validExternalUrl };
