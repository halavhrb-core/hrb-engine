export type Decision = "allow" | "deny";

export const defaultDecision: Decision = "deny";

export type Role = "platform_admin" | "tenant_admin" | "accountant" | "approver" | "auditor";
export type Action =
  | "identity.manage"
  | "journal.create"
  | "journal.submit"
  | "journal.approve"
  | "journal.post"
  | "audit.read";

const grants: Readonly<Record<Role, readonly Action[]>> = {
  platform_admin: ["identity.manage", "audit.read"],
  tenant_admin: ["identity.manage", "audit.read"],
  accountant: ["journal.create", "journal.submit"],
  approver: ["journal.approve"],
  auditor: ["audit.read"]
};

export interface AuthorizationRequest {
  readonly actorTenantId: string;
  readonly resourceTenantId: string;
  readonly actorId: string;
  readonly initiatorId?: string;
  readonly roles: readonly Role[];
  readonly action: Action;
}

export interface AuthorizationResult {
  readonly decision: Decision;
  readonly reason: "granted" | "tenant_mismatch" | "self_approval_prohibited" | "missing_permission";
}

export function authorize(request: AuthorizationRequest): AuthorizationResult {
  if (request.actorTenantId !== request.resourceTenantId) {
    return { decision: "deny", reason: "tenant_mismatch" };
  }
  if (request.action === "journal.approve" && request.initiatorId === request.actorId) {
    return { decision: "deny", reason: "self_approval_prohibited" };
  }
  const allowed = request.roles.some((role) => grants[role].includes(request.action));
  return allowed
    ? { decision: "allow", reason: "granted" }
    : { decision: "deny", reason: "missing_permission" };
}
