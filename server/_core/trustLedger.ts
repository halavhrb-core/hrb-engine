import { createHash, randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";

export type TrustActorKind = "USER" | "SYSTEM" | "AGENT" | "CONNECTOR";
export type TrustClassification = "INTERNAL_SANITIZED" | "CONFIDENTIAL" | "RESTRICTED";

export type TrustLedgerInput = {
  tenantId: string;
  chainId: string;
  subjectType: string;
  subjectId: string;
  eventType: string;
  actorKind: TrustActorKind;
  actorId: string;
  dataClassification: TrustClassification;
  sourceRefs: unknown[];
  payload: Record<string, unknown>;
};

export type TrustLedgerReceipt = {
  entryId: string;
  chainId: string;
  sequenceNo: number;
  entryHash: string;
  previousEntryHash: string | null;
  payloadSha256: string;
};

function stable(value: unknown): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(stable).join(",")}]`;
  const record = value as Record<string, unknown>;
  return `{${Object.keys(record).sort().map(key => `${JSON.stringify(key)}:${stable(record[key])}`).join(",")}}`;
}

export function sha256(value: unknown): string {
  return createHash("sha256").update(stable(value), "utf8").digest("hex");
}

export function trustEntryHash(input: {
  tenantId: string;
  chainId: string;
  sequenceNo: number;
  subjectType: string;
  subjectId: string;
  eventType: string;
  actorKind: TrustActorKind;
  actorId: string;
  dataClassification: TrustClassification;
  sourceRefs: unknown[];
  payloadSha256: string;
  previousEntryHash: string | null;
}): string {
  return sha256({ ...input, protocol: "HRB_TRUST_LEDGER_V1" });
}

/**
 * Appends an evidence receipt in the same database transaction that reserves the
 * sequence slot for its tenant+chain. No update or delete API exists: corrections
 * are represented by a new referenced entry, preserving the original record.
 */
export async function appendTrustLedgerEntry(db: any, input: TrustLedgerInput): Promise<TrustLedgerReceipt> {
  const entryId = randomUUID();
  const payloadSha256 = sha256(input.payload);

  return db.transaction(async (tx: any) => {
    // Serialise writers per tenant chain. The value is internal and never user supplied.
    await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${`${input.tenantId}:${input.chainId}`}))`);
    const previousResult = await tx.execute(sql`
      SELECT sequence_no, entry_hash
      FROM trust_ledger_entries
      WHERE tenant_id = ${input.tenantId} AND chain_id = ${input.chainId}
      ORDER BY sequence_no DESC
      LIMIT 1
    `);
    const previous = (previousResult.rows?.[0] ?? null) as { sequence_no?: number; entry_hash?: string } | null;
    const sequenceNo = Number(previous?.sequence_no ?? 0) + 1;
    const previousEntryHash = previous?.entry_hash ?? null;
    const entryHash = trustEntryHash({
      tenantId: input.tenantId,
      chainId: input.chainId,
      sequenceNo,
      subjectType: input.subjectType,
      subjectId: input.subjectId,
      eventType: input.eventType,
      actorKind: input.actorKind,
      actorId: input.actorId,
      dataClassification: input.dataClassification,
      sourceRefs: input.sourceRefs,
      payloadSha256,
      previousEntryHash,
    });

    await tx.execute(sql`
      INSERT INTO trust_ledger_entries
        (entry_id, tenant_id, chain_id, sequence_no, subject_type, subject_id, event_type,
         actor_kind, actor_id, data_classification, source_refs, payload_sha256,
         previous_entry_hash, entry_hash)
      VALUES
        (${entryId}, ${input.tenantId}, ${input.chainId}, ${sequenceNo}, ${input.subjectType},
         ${input.subjectId}, ${input.eventType}, ${input.actorKind}, ${input.actorId},
         ${input.dataClassification}, ${JSON.stringify(input.sourceRefs)}::jsonb, ${payloadSha256},
         ${previousEntryHash}, ${entryHash})
    `);

    return { entryId, chainId: input.chainId, sequenceNo, entryHash, previousEntryHash, payloadSha256 };
  });
}

export function redactForOwner(value: string, maxLength = 700): string {
  return value.replace(/[\r\n\t]+/g, " ").trim().slice(0, maxLength);
}
