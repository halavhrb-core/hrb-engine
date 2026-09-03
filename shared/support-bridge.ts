/**
 * HRB Support Bridge shared contract.
 *
 * The browser and server consume the same capability and action catalogue so a
 * support operator cannot request a command that the subscriber did not see in
 * the consent screen. Unknown actions fail closed; there is deliberately no
 * arbitrary-shell escape hatch.
 */

export const SUPPORT_CAPABILITIES = [
  "device:diagnostics",
  "screen:view",
  "app:assist",
  "app:execute",
  "integration:manage",
  "feature:request",
] as const;

export type SupportCapability = (typeof SUPPORT_CAPABILITIES)[number];

export const SUPPORT_SESSION_MODES = ["OBSERVE", "ASSIST", "CONTROL"] as const;
export type SupportSessionMode = (typeof SUPPORT_SESSION_MODES)[number];

export const SUPPORT_ACTIONS = [
  "COLLECT_DIAGNOSTICS",
  "CHECK_CONNECTIVITY",
  "REFRESH_APPLICATION",
  "CLEAR_APPLICATION_CACHE",
  "RELOAD_CONFIGURATION",
  "RECONNECT_INTEGRATION",
  "UNLINK_INTEGRATION",
  "ROLLBACK_LAST_SUPPORT_CHANGE",
  "FORMAT_DEVICE",
] as const;

export type SupportAction = (typeof SUPPORT_ACTIONS)[number];
export type SupportActionRisk = "READ_ONLY" | "LOW" | "MEDIUM" | "HIGH" | "PROHIBITED";

export interface SupportActionPolicy {
  labelAr: string;
  capability: SupportCapability;
  risk: SupportActionRisk;
  customerApprovalPerAction: boolean;
  browserExecutable: boolean;
  supported: boolean;
  reversible: boolean;
}

export const SUPPORT_ACTION_POLICY: Readonly<Record<SupportAction, SupportActionPolicy>> = {
  COLLECT_DIAGNOSTICS: {
    labelAr: "جمع تشخيصات التطبيق والجهاز",
    capability: "device:diagnostics",
    risk: "READ_ONLY",
    customerApprovalPerAction: false,
    browserExecutable: true,
    supported: true,
    reversible: true,
  },
  CHECK_CONNECTIVITY: {
    labelAr: "فحص الاتصال بخدمات HRB",
    capability: "device:diagnostics",
    risk: "READ_ONLY",
    customerApprovalPerAction: false,
    browserExecutable: true,
    supported: true,
    reversible: true,
  },
  REFRESH_APPLICATION: {
    labelAr: "تحديث واجهة HRB",
    capability: "app:assist",
    risk: "LOW",
    customerApprovalPerAction: true,
    browserExecutable: true,
    supported: true,
    reversible: true,
  },
  CLEAR_APPLICATION_CACHE: {
    labelAr: "تنظيف ذاكرة HRB المؤقتة",
    capability: "app:execute",
    risk: "MEDIUM",
    customerApprovalPerAction: true,
    browserExecutable: true,
    supported: true,
    reversible: false,
  },
  RELOAD_CONFIGURATION: {
    labelAr: "إعادة تحميل إعدادات المؤسسة",
    capability: "app:execute",
    risk: "MEDIUM",
    customerApprovalPerAction: true,
    browserExecutable: true,
    supported: true,
    reversible: true,
  },
  RECONNECT_INTEGRATION: {
    labelAr: "إعادة اتصال موصل خارجي",
    capability: "integration:manage",
    risk: "HIGH",
    customerApprovalPerAction: true,
    browserExecutable: false,
    supported: true,
    reversible: true,
  },
  UNLINK_INTEGRATION: {
    labelAr: "فك ارتباط موصل خارجي",
    capability: "integration:manage",
    risk: "HIGH",
    customerApprovalPerAction: true,
    browserExecutable: false,
    supported: true,
    reversible: true,
  },
  ROLLBACK_LAST_SUPPORT_CHANGE: {
    labelAr: "الرجوع عن آخر تغيير دعم",
    capability: "app:execute",
    risk: "HIGH",
    customerApprovalPerAction: true,
    browserExecutable: false,
    supported: true,
    reversible: true,
  },
  FORMAT_DEVICE: {
    labelAr: "فرمتة الجهاز",
    capability: "app:execute",
    risk: "PROHIBITED",
    customerApprovalPerAction: true,
    browserExecutable: false,
    supported: false,
    reversible: false,
  },
};

export function isSupportCapability(value: string): value is SupportCapability {
  return (SUPPORT_CAPABILITIES as readonly string[]).includes(value);
}

export function isSupportAction(value: string): value is SupportAction {
  return (SUPPORT_ACTIONS as readonly string[]).includes(value);
}

export function uniqueCapabilities(values: readonly SupportCapability[]): SupportCapability[] {
  return Array.from(new Set(values)).filter(isSupportCapability);
}

export function actionAllowedBySession(
  action: SupportAction,
  approvedCapabilities: readonly string[],
): { allowed: boolean; reason?: string; policy: SupportActionPolicy } {
  const policy = SUPPORT_ACTION_POLICY[action];
  if (!policy.supported || policy.risk === "PROHIBITED") {
    return {
      allowed: false,
      reason: "هذا الإجراء محظور في موصل HRB ولا يمكن تحويله إلى أمر عام للجهاز",
      policy,
    };
  }
  if (!approvedCapabilities.includes(policy.capability)) {
    return {
      allowed: false,
      reason: `لم يوافق المشترك على الصلاحية المطلوبة: ${policy.capability}`,
      policy,
    };
  }
  return { allowed: true, policy };
}
