export interface AuditRecordInput {
  readonly id: string;
  readonly tenantId: string;
  readonly legalEntityId: string;
  readonly branchId?: string;
  readonly actorId: string;
  readonly action: string;
  readonly resourceType: string;
  readonly resourceId: string;
  readonly occurredAt: string;
  readonly details: Readonly<Record<string, string>>;
}

export interface AuditRecord extends AuditRecordInput {
  readonly sequence: number;
  readonly previousHash: string;
  readonly hash: string;
}

function canonical(input: AuditRecordInput, sequence: number, previousHash: string): string {
  const details = Object.entries(input.details).sort(([a], [b]) => a.localeCompare(b));
  return JSON.stringify({ ...input, details, sequence, previousHash });
}

function checksum(value: string): string {
  let state = 2166136261;
  for (const char of value) {
    state ^= char.codePointAt(0) ?? 0;
    state = Math.imul(state, 16777619);
  }
  return (state >>> 0).toString(16).padStart(8, "0");
}

export function appendAudit(
  chain: readonly AuditRecord[],
  input: AuditRecordInput
): readonly AuditRecord[] {
  const previous = chain.at(-1);
  if (previous && previous.tenantId !== input.tenantId) {
    throw new Error("An audit chain cannot cross tenant boundaries");
  }
  if (previous && previous.legalEntityId !== input.legalEntityId) {
    throw new Error("An audit chain cannot cross legal-entity boundaries");
  }
  const sequence = (previous?.sequence ?? 0) + 1;
  const previousHash = previous?.hash ?? "GENESIS";
  const record = Object.freeze({
    ...input,
    details: Object.freeze({ ...input.details }),
    sequence,
    previousHash,
    hash: checksum(canonical(input, sequence, previousHash))
  });
  return Object.freeze([...chain, record]);
}

export function verifyAudit(chain: readonly AuditRecord[]): boolean {
  let previousHash = "GENESIS";
  for (let index = 0; index < chain.length; index += 1) {
    const record = chain[index]!;
    if (record.sequence !== index + 1 || record.previousHash !== previousHash) return false;
    const { sequence, previousHash: storedPreviousHash, hash, ...input } = record;
    if (hash !== checksum(canonical(input, sequence, storedPreviousHash))) return false;
    previousHash = hash;
  }
  return true;
}
