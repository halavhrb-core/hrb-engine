import { Actor, authorize, EventOutbox, PlatformError } from "./governance";

export const SAUDI_ADAPTERS = Object.freeze({
  GOSI: "NOT_CONFIGURED",
  WPS: "NOT_CONFIGURED",
  MUDAD: "NOT_CONFIGURED",
  QIWA: "NOT_CONFIGURED",
});
export const WORKFORCE_EVENTS = [
  "PAYROLL_APPROVED",
  "PAYROLL_POSTED",
  "EMPLOYEE_ADVANCE_APPROVED",
  "EXPENSE_REIMBURSEMENT_APPROVED",
] as const;
type Leave = {
  tenantId: string;
  employeeId: string;
  start: Date;
  end: Date;
  days: number;
};

export function requestLeave(
  actor: Actor,
  existing: readonly Leave[],
  request: Leave,
  balance: number
) {
  authorize(actor, request.tenantId, "leave.request");
  if (
    request.end < request.start ||
    request.days <= 0 ||
    request.days > balance
  )
    throw new PlatformError("INVALID_LEAVE_BALANCE");
  if (
    existing.some(
      x =>
        x.employeeId === request.employeeId &&
        x.start <= request.end &&
        x.end >= request.start
    )
  )
    throw new PlatformError("LEAVE_OVERLAP");
  return Object.freeze({ ...request, status: "PENDING" as const });
}

export function viewPayslip(
  actor: Actor,
  payslip: { tenantId: string; employeeUserId: string },
  audit: EventOutbox
) {
  authorize(
    actor,
    payslip.tenantId,
    actor.userId === payslip.employeeUserId
      ? "payslip.self.read"
      : "payroll.read"
  );
  audit.emit(payslip.tenantId, "SENSITIVE_PAYSLIP_VIEWED", {
    actorId: actor.userId,
    subjectId: payslip.employeeUserId,
  });
  return payslip;
}
