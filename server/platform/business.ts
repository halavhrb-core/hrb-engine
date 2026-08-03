import {
  Actor,
  authorize,
  assertVersion,
  EventOutbox,
  PlatformError,
} from "./governance";

export const BUSINESS_EVENTS = [
  "CREDIT_LIMIT_CHANGED",
  "CONTRACT_APPROVED",
  "SUBSCRIPTION_ACTIVATED",
  "SUBSCRIPTION_RENEWED",
  "SUPPLIER_INVOICE_APPROVED",
] as const;
export type ContractVersion = Readonly<{
  number: number;
  terms: string;
  approvedAt?: Date;
}>;
export type Contract = {
  id: string;
  tenantId: string;
  status: "DRAFT" | "PENDING" | "APPROVED" | "TERMINATED";
  versions: ContractVersion[];
  version: number;
  expiresAt?: Date;
};

export class BusinessService {
  constructor(private readonly outbox: EventOutbox) {}
  changeCreditLimit(
    actor: Actor,
    customer: { tenantId: string; creditLimit: number; exposure: number },
    limit: number
  ) {
    authorize(actor, customer.tenantId, "customers.credit.manage");
    if (!Number.isFinite(limit) || limit < customer.exposure)
      throw new PlatformError("CREDIT_LIMIT_BELOW_EXPOSURE");
    customer.creditLimit = limit;
    this.outbox.emit(customer.tenantId, "CREDIT_LIMIT_CHANGED", { limit });
  }
  submitContract(actor: Actor, contract: Contract, expectedVersion: number) {
    authorize(actor, contract.tenantId, "contracts.create");
    assertVersion(contract.version, expectedVersion);
    if (contract.status !== "DRAFT")
      throw new PlatformError("INVALID_CONTRACT_STATE");
    contract.status = "PENDING";
    contract.version++;
  }
  approveContract(actor: Actor, contract: Contract, expectedVersion: number) {
    authorize(actor, contract.tenantId, "contracts.approve");
    assertVersion(contract.version, expectedVersion);
    if (contract.status !== "PENDING" || contract.versions.at(-1)?.approvedAt)
      throw new PlatformError("INVALID_CONTRACT_STATE");
    const latest = contract.versions.at(-1)!;
    contract.versions[contract.versions.length - 1] = Object.freeze({
      ...latest,
      approvedAt: new Date(),
    });
    contract.status = "APPROVED";
    contract.version++;
    this.outbox.emit(contract.tenantId, "CONTRACT_APPROVED", {
      contractId: contract.id,
      version: latest.number,
    });
  }
  amend(actor: Actor, contract: Contract, terms: string) {
    authorize(actor, contract.tenantId, "contracts.create");
    if (contract.status !== "APPROVED")
      throw new PlatformError("CONTRACT_NOT_APPROVED");
    contract.versions.push(
      Object.freeze({ number: contract.versions.length + 1, terms })
    );
    contract.status = "DRAFT";
    contract.version++;
  }
}
