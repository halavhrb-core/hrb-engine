export type Decision = "allow" | "deny";

export const defaultDecision: Decision = "deny";

export type Role =
  | "platform_admin"
  | "tenant_admin"
  | "finance_manager"
  | "branch_manager"
  | "accountant"
  | "approver"
  | "auditor";
export type Action =
  | "identity.manage"
  | "organization.manage"
  | "branch.manage"
  | "chart.manage"
  | "period.manage"
  | "journal.create"
  | "journal.submit"
  | "journal.approve"
  | "journal.post"
  | "journal.reverse"
  | "lease.measure"
  | "lease.remeasure"
  | "guarantee.evaluate"
  | "guarantee.verify"
  | "guarantee.approve_rule_set"
  | "guarantee.read"
  | "advisory.propose"
  | "advisory.review"
  | "advisory.approve"
  | "advisory.apply"
  | "zatca.prepare"
  | "evidence.read"
  | "report.read"
  | "audit.read";

const grants: Readonly<Record<Role, readonly Action[]>> = {
  platform_admin: ["identity.manage", "audit.read"],
  tenant_admin: ["identity.manage", "organization.manage", "branch.manage", "audit.read"],
  finance_manager: [
    "branch.manage",
    "chart.manage",
    "period.manage",
    "journal.post",
    "journal.reverse",
    "lease.measure",
    "lease.remeasure",
    "guarantee.evaluate",
    "guarantee.read",
    "advisory.propose",
    "advisory.apply",
    "zatca.prepare",
    "evidence.read",
    "report.read",
    "audit.read"
  ],
  branch_manager: ["evidence.read", "report.read"],
  accountant: [
    "journal.create",
    "journal.submit",
    "lease.measure",
    "guarantee.evaluate",
    "guarantee.read",
    "advisory.propose",
    "zatca.prepare",
    "evidence.read",
    "report.read"
  ],
  approver: [
    "journal.approve",
    "guarantee.verify",
    "guarantee.approve_rule_set",
    "guarantee.read",
    "advisory.review",
    "advisory.approve",
    "evidence.read",
    "report.read"
  ],
  auditor: ["guarantee.read", "evidence.read", "report.read", "audit.read"]
};

export interface AuthorizationRequest {
  readonly actorTenantId: string;
  readonly resourceTenantId: string;
  readonly actorLegalEntityIds: readonly string[];
  readonly resourceLegalEntityId: string;
  readonly actorBranchIds: readonly string[] | "all";
  readonly resourceBranchId?: string;
  readonly actorId: string;
  readonly initiatorId?: string;
  readonly roles: readonly Role[];
  readonly action: Action;
}

export interface AuthorizationResult {
  readonly decision: Decision;
  readonly reason:
    | "granted"
    | "tenant_mismatch"
    | "legal_entity_mismatch"
    | "branch_mismatch"
    | "self_approval_prohibited"
    | "missing_permission";
}

export function authorize(request: AuthorizationRequest): AuthorizationResult {
  if (request.actorTenantId !== request.resourceTenantId) {
    return { decision: "deny", reason: "tenant_mismatch" };
  }
  if (!request.actorLegalEntityIds.includes(request.resourceLegalEntityId)) {
    return { decision: "deny", reason: "legal_entity_mismatch" };
  }
  if (
    request.resourceBranchId &&
    request.actorBranchIds !== "all" &&
    !request.actorBranchIds.includes(request.resourceBranchId)
  ) {
    return { decision: "deny", reason: "branch_mismatch" };
  }
  if (
    (
      request.action === "journal.approve" ||
      request.action === "advisory.approve" ||
      request.action === "guarantee.verify" ||
      request.action === "guarantee.approve_rule_set"
    ) &&
    request.initiatorId === request.actorId
  ) {
    return { decision: "deny", reason: "self_approval_prohibited" };
  }
  const allowed = request.roles.some((role) => grants[role].includes(request.action));
  return allowed
    ? { decision: "allow", reason: "granted" }
    : { decision: "deny", reason: "missing_permission" };
}
