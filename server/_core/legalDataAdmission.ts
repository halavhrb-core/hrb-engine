import { sql } from "drizzle-orm";
import { TRPCError } from "@trpc/server";
import { getDb } from "../db";

export const LEGAL_DATA_GATE_NAME_AR = "بوابة القبول النظامي للبيانات الحقيقية";
export const LEGAL_DATA_GATE_NAME_EN = "Legal Data Admission Gate";
export const CONSENT_POLICY_VERSION = "HRB-PDPL-2026-08-07-v1";

export const CONSENT_PURPOSES = [
  "ai_external_processing",
  "voice_recording",
  "voice_external_processing",
  "precise_location",
] as const;
export type ConsentPurpose = (typeof CONSENT_PURPOSES)[number];

type AdmissionRow = {
  admission_status?: string | null;
  registration_status?: string | null;
  subscription_status?: string | null;
  trial_end?: Date | string | null;
  privacy_notice_version?: string | null;
  dpa_version?: string | null;
  retention_policy_version?: string | null;
  incident_response_version?: string | null;
  isolation_revision?: string | null;
  data_residency_reviewed?: boolean | null;
};

export type LegalDataAdmissionResult = {
  gate: typeof LEGAL_DATA_GATE_NAME_EN;
  allowed: boolean;
  status: "APPROVED" | "LOCKED" | "VERIFYING" | "SUSPENDED" | "REVOKED";
  reasonCodes: string[];
  trialEndsAt: string | null;
};

function locked(reasonCodes: string[], status: LegalDataAdmissionResult["status"] = "LOCKED"): LegalDataAdmissionResult {
  return { gate: LEGAL_DATA_GATE_NAME_EN, allowed: false, status, reasonCodes, trialEndsAt: null };
}

export async function evaluateLegalDataAdmission(tenantId: string): Promise<LegalDataAdmissionResult> {
  const db = await getDb();
  if (!db) return locked(["DATABASE_UNAVAILABLE"]);

  try {
    const result = await db.execute(sql`
      SELECT
        a.status AS admission_status,
        a.privacy_notice_version,
        a.dpa_version,
        a.retention_policy_version,
        a.incident_response_version,
        a.isolation_revision,
        a.data_residency_reviewed,
        r.verification_status AS registration_status,
        s.status AS subscription_status,
        s.trial_end
      FROM legal_data_admissions a
      LEFT JOIN tenant_registrations r ON r.tenant_id = a.tenant_id
      LEFT JOIN tenant_subscriptions s ON s.tenant_id = a.tenant_id
      WHERE a.tenant_id = ${tenantId}
      LIMIT 1
    `);
    const row = result.rows[0] as AdmissionRow | undefined;
    if (!row) return locked(["ADMISSION_RECORD_MISSING"]);

    const status = String(row.admission_status ?? "LOCKED") as LegalDataAdmissionResult["status"];
    const reasons: string[] = [];
    if (status !== "APPROVED") reasons.push(`ADMISSION_${status}`);
    if (row.registration_status !== "VERIFIED") reasons.push("ORGANIZATION_NOT_VERIFIED");

    const subscriptionStatus = String(row.subscription_status ?? "");
    const trialEnd = row.trial_end ? new Date(row.trial_end) : null;
    const entitlementActive = subscriptionStatus === "ACTIVE" ||
      (subscriptionStatus === "TRIAL" && trialEnd instanceof Date && !Number.isNaN(trialEnd.getTime()) && trialEnd.getTime() > Date.now());
    if (!entitlementActive) reasons.push("ENTITLEMENT_INACTIVE");

    if (!row.privacy_notice_version) reasons.push("PRIVACY_NOTICE_MISSING");
    if (!row.dpa_version) reasons.push("DPA_MISSING");
    if (!row.retention_policy_version) reasons.push("RETENTION_POLICY_MISSING");
    if (!row.incident_response_version) reasons.push("INCIDENT_RESPONSE_MISSING");
    if (!row.isolation_revision) reasons.push("TENANT_ISOLATION_UNVERIFIED");
    if (row.data_residency_reviewed !== true) reasons.push("DATA_RESIDENCY_REVIEW_MISSING");

    return {
      gate: LEGAL_DATA_GATE_NAME_EN,
      allowed: reasons.length === 0,
      status,
      reasonCodes: reasons,
      trialEndsAt: trialEnd && !Number.isNaN(trialEnd.getTime()) ? trialEnd.toISOString() : null,
    };
  } catch {
    return locked(["ADMISSION_SCHEMA_UNAVAILABLE"]);
  }
}

export async function assertLegalDataAdmission(tenantId: string): Promise<void> {
  const result = await evaluateLegalDataAdmission(tenantId);
  if (!result.allowed) {
    throw new TRPCError({
      code: "PRECONDITION_FAILED",
      message: `${LEGAL_DATA_GATE_NAME_AR} مغلقة: ${result.reasonCodes.join(", ")}`,
    });
  }
}

/**
 * External AI is an optional, higher-risk purpose. A tenant may be fully admitted
 * for ordinary HRB data processing while external AI remains disabled. This gate
 * therefore sits on top of the normal legal-data gate and fails closed when the
 * explicit tenant-level approval is absent.
 */
export async function assertTenantExternalAiEnabled(tenantId: string): Promise<void> {
  await assertLegalDataAdmission(tenantId);
  const db = await getDb();
  if (!db) {
    throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "تعذر التحقق من بوابة الذكاء الاصطناعي الخارجي" });
  }
  try {
    const result = await db.execute(sql`
      SELECT ai_external_enabled
      FROM legal_data_admissions
      WHERE tenant_id = ${tenantId} AND status = 'APPROVED'
      LIMIT 1
    `);
    const enabled = (result.rows[0] as { ai_external_enabled?: boolean } | undefined)?.ai_external_enabled === true;
    if (!enabled) {
      throw new TRPCError({
        code: "PRECONDITION_FAILED",
        message: "المعالجة الخارجية بالذكاء الاصطناعي غير مفعلة لهذه المؤسسة",
      });
    }
  } catch (error) {
    if (error instanceof TRPCError) throw error;
    throw new TRPCError({
      code: "PRECONDITION_FAILED",
      message: "تعذر إثبات اعتماد المعالجة الخارجية بالذكاء الاصطناعي",
    });
  }
}

export async function getConsentStatus(tenantId: string, userId: number): Promise<Record<ConsentPurpose, boolean>> {
  const status = Object.fromEntries(CONSENT_PURPOSES.map(purpose => [purpose, false])) as Record<ConsentPurpose, boolean>;
  const db = await getDb();
  if (!db) return status;

  try {
    const result = await db.execute(sql`
      SELECT DISTINCT ON (purpose) purpose, status
      FROM consent_events
      WHERE tenant_id = ${tenantId}
        AND user_id = ${userId}
        AND policy_version = ${CONSENT_POLICY_VERSION}
      ORDER BY purpose, created_at DESC
    `);
    for (const item of result.rows as Array<{ purpose?: string; status?: string }>) {
      if ((CONSENT_PURPOSES as readonly string[]).includes(String(item.purpose))) {
        status[item.purpose as ConsentPurpose] = item.status === "GRANTED";
      }
    }
  } catch {
    return status;
  }
  return status;
}

export async function assertUserConsent(tenantId: string, userId: number, purpose: ConsentPurpose): Promise<void> {
  const status = await getConsentStatus(tenantId, userId);
  if (!status[purpose]) {
    throw new TRPCError({
      code: "FORBIDDEN",
      message: `يلزم اعتماد موافقة المستخدم لغرض ${purpose} من مركز الخصوصية`,
    });
  }
}

export async function recordConsent(input: {
  tenantId: string;
  userId: number;
  purpose: ConsentPurpose;
  status: "GRANTED" | "REVOKED";
  source?: string;
}): Promise<void> {
  const db = await getDb();
  if (!db) throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "تعذر حفظ سجل الموافقة" });
  await db.execute(sql`
    INSERT INTO consent_events
      (tenant_id, user_id, purpose, policy_version, status, source, created_at)
    VALUES
      (${input.tenantId}, ${input.userId}, ${input.purpose}, ${CONSENT_POLICY_VERSION},
       ${input.status}, ${input.source ?? "web"}, NOW())
  `);
}
