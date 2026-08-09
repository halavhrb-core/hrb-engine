import { Actor, authorize, EventOutbox, PlatformError } from "./governance";

export const OPERATIONS_EVENTS = [
  "PROJECT_COST_INCURRED",
  "PROGRESS_CLAIM_APPROVED",
  "RETENTION_RECOGNIZED",
  "MATERIAL_ISSUED_TO_PROJECT",
  "ASSET_ACQUIRED",
  "MAINTENANCE_COMPLETED",
] as const;
export function progress(
  tasks: readonly { weight: number; completion: number }[]
) {
  const weight = tasks.reduce((n, t) => n + t.weight, 0);
  if (
    weight <= 0 ||
    tasks.some(t => t.weight < 0 || t.completion < 0 || t.completion > 100)
  )
    throw new PlatformError("INVALID_PROGRESS");
  return tasks.reduce((n, t) => n + t.weight * t.completion, 0) / weight;
}
export function certifyClaim(
  actor: Actor,
  claim: {
    tenantId: string;
    quantity: number;
    boqQuantity: number;
    approvedVariation: number;
    gross: number;
    retentionRate: number;
  },
  outbox: EventOutbox
) {
  authorize(actor, claim.tenantId, "projects.claims.approve");
  if (claim.quantity > claim.boqQuantity + claim.approvedVariation)
    throw new PlatformError("BOQ_EXCEEDED");
  if (claim.retentionRate < 0 || claim.retentionRate > 1)
    throw new PlatformError("INVALID_RETENTION");
  const retention = claim.gross * claim.retentionRate;
  outbox.emit(claim.tenantId, "PROGRESS_CLAIM_APPROVED", {
    gross: claim.gross,
    retention,
  });
  return { retention, net: claim.gross - retention };
}
