import { createHash, randomUUID, verify as verifySignature } from "node:crypto";
import type { Express, Request, Response } from "express";
import { sql } from "drizzle-orm";
import { createContext } from "../_core/context";
import { evaluateLegalDataAdmission } from "../_core/legalDataAdmission";
import { resolveTenantId } from "../_core/tenant";
import { getDb } from "../db";
import {
  batchFingerprint,
  createEdgeCredential,
  sha256,
  smartEdgeBatchSchema,
  smartEdgeRegistrationSchema,
  stableJson,
} from "./contracts";

const MAX_RAW_RECORD_BYTES = 256 * 1024;
const MAX_BATCH_BYTES = 10 * 1024 * 1024;

type EdgeRow = {
  edge_id: string;
  tenant_id: string;
  sector_code: string;
  source_fingerprint: string;
  connection_state: "PENDING_APPROVAL" | "APPROVED" | "SUSPENDED" | "REVOKED";
  latest_sequence: number;
  registered_by: number;
  device_public_key: string;
};

function noStore(res: Response) {
  res.setHeader("Cache-Control", "no-store");
}

function correlationId() {
  return randomUUID();
}

function secretFrom(req: Request): string | null {
  const value = req.header("x-hrb-edge-key");
  return typeof value === "string" && value.length >= 32 ? value : null;
}

function credentialHash(value: string) {
  return createHash("sha256").update(value, "utf8").digest("hex");
}

function validEdgeId(value: unknown): value is string {
  return typeof value === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

async function ownerSession(req: Request, res: Response) {
  const ctx = await createContext({ req, res } as any);
  if (!ctx.user || ctx.user.role !== "admin") return null;
  try {
    return { user: ctx.user, tenantId: resolveTenantId(ctx.user as any) };
  } catch {
    return null;
  }
}

async function requireLegalAdmission(tenantId: string, res: Response): Promise<boolean> {
  const admission = await evaluateLegalDataAdmission(tenantId);
  if (admission.allowed) return true;
  res.status(412).json({ error: "LEGAL_DATA_ADMISSION_REQUIRED", status: admission.status });
  return false;
}

async function edgeSession(edgeId: string, key: string): Promise<EdgeRow | null> {
  const db = await getDb();
  if (!db) return null;
  const result = await db.execute(sql`SELECT edge_id, tenant_id, sector_code, source_fingerprint,
      connection_state, latest_sequence, registered_by, device_public_key
    FROM smart_edge_connections
    WHERE edge_id = ${edgeId} AND credential_hash = ${credentialHash(key)}
    LIMIT 1`);
  return (result.rows[0] as EdgeRow | undefined) ?? null;
}

async function auditEdge(
  tenantId: string,
  edgeId: string,
  actorType: "OWNER" | "EDGE" | "SYSTEM",
  actorReference: string,
  action: string,
  detail: Record<string, unknown>,
) {
  const db = await getDb();
  if (!db) return;
  await db.execute(sql`INSERT INTO smart_edge_audit_log
    (tenant_id, edge_id, actor_type, actor_reference, action, correlation_id, detail)
    VALUES (${tenantId}, ${edgeId}, ${actorType}, ${actorReference}, ${action}, ${correlationId()}, ${JSON.stringify(detail)}::jsonb)`);
}

async function quarantineEdge(
  tenantId: string,
  edgeId: string,
  edgeSequence: number | null,
  reasonCode: string,
  payload: unknown,
  metadata: Record<string, unknown>,
) {
  const db = await getDb();
  if (!db) return;
  const fingerprint = sha256(payload);
  await db.execute(sql`INSERT INTO smart_edge_quarantine
    (tenant_id, edge_id, edge_sequence, reason_code, payload_fingerprint, metadata)
    VALUES (${tenantId}, ${edgeId}, ${edgeSequence}, ${reasonCode}, ${fingerprint}, ${JSON.stringify(metadata)}::jsonb)`);
  await auditEdge(tenantId, edgeId, "EDGE", edgeId, "BATCH_QUARANTINED", {
    reasonCode,
    payloadFingerprint: fingerprint,
    ...metadata,
  });
}

function signedRequestPayload(req: Request, timestamp: string) {
  return `${req.method.toUpperCase()}\n${req.path}\n${timestamp}\n${stableJson(req.body ?? null)}`;
}

function hasValidDeviceSignature(req: Request, edge: EdgeRow): boolean {
  const timestamp = req.header("x-hrb-edge-timestamp");
  const encodedSignature = req.header("x-hrb-edge-signature");
  if (!timestamp || !encodedSignature || !/^\d{13}$/.test(timestamp)) return false;
  if (Math.abs(Date.now() - Number(timestamp)) > 5 * 60 * 1000) return false;
  try {
    return verifySignature(null, Buffer.from(signedRequestPayload(req, timestamp)), edge.device_public_key, Buffer.from(encodedSignature, "base64url"));
  } catch {
    return false;
  }
}

function parseRegistration(req: Request) {
  return smartEdgeRegistrationSchema.safeParse(req.body);
}

function parseBatch(req: Request) {
  return smartEdgeBatchSchema.safeParse(req.body);
}

/**
 * Registers Smart Edge endpoints before the SPA fallback. The API accepts no
 * tenant identifier from the local device; tenant binding comes from the
 * credential lookup and all server writes retain that predicate.
 */
export function registerSmartEdgeRoutes(app: Express) {
  app.post("/api/smart-edge/registrations", async (req, res) => {
    noStore(res);
    const owner = await ownerSession(req, res);
    if (!owner) return res.status(401).json({ error: "OWNER_SESSION_REQUIRED" });
    const parsed = parseRegistration(req);
    if (!parsed.success) return res.status(400).json({ error: "INVALID_EDGE_REGISTRATION" });

    const db = await getDb();
    if (!db) return res.status(503).json({ error: "DATABASE_UNAVAILABLE" });
    const edgeId = randomUUID();
    const credential = createEdgeCredential();
    const input = parsed.data;
    try {
      await db.execute(sql`INSERT INTO smart_edge_connections
        (edge_id, tenant_id, edge_label, sector_code, source_kind, source_fingerprint,
         device_public_key, requested_branches, consent_reference, connection_state,
         credential_hash, credential_hint, registered_by)
        VALUES (${edgeId}, ${owner.tenantId}, ${input.edgeLabel}, ${input.sectorCode},
         ${input.sourceKind}, ${input.sourceFingerprint}, ${input.devicePublicKey},
         ${JSON.stringify(input.requestedBranches)}::jsonb, ${input.consentReference},
         'PENDING_APPROVAL', ${credential.hash}, ${credential.hint}, ${owner.user.id})`);
      await auditEdge(owner.tenantId, edgeId, "OWNER", String(owner.user.id), "EDGE_REGISTERED", {
        sectorCode: input.sectorCode,
        sourceKind: input.sourceKind,
        sourceFingerprint: input.sourceFingerprint,
        consentReference: input.consentReference,
      });
    } catch {
      return res.status(409).json({ error: "EDGE_LABEL_ALREADY_EXISTS" });
    }

    return res.status(201).json({
      edgeId,
      connectionState: "PENDING_APPROVAL",
      edgeCredential: credential.value,
      credentialHint: credential.hint,
    });
  });

  app.get("/api/smart-edge/registrations", async (req, res) => {
    noStore(res);
    const owner = await ownerSession(req, res);
    if (!owner) return res.status(401).json({ error: "OWNER_SESSION_REQUIRED" });
    const db = await getDb();
    if (!db) return res.status(503).json({ error: "DATABASE_UNAVAILABLE" });
    const result = await db.execute(sql`SELECT edge_id, edge_label, sector_code, source_kind,
      source_fingerprint, requested_branches, consent_reference, connection_state,
      credential_hint, last_seen_at, latest_sequence, created_at, approved_at
      FROM smart_edge_connections WHERE tenant_id = ${owner.tenantId}
      ORDER BY created_at DESC LIMIT 100`);
    return res.status(200).json({ connections: result.rows });
  });

  app.post("/api/smart-edge/registrations/:edgeId/approve", async (req, res) => {
    noStore(res);
    const owner = await ownerSession(req, res);
    if (!owner) return res.status(401).json({ error: "OWNER_SESSION_REQUIRED" });
    if (!(await requireLegalAdmission(owner.tenantId, res))) return;
    const edgeId = req.params.edgeId;
    if (!validEdgeId(edgeId)) return res.status(400).json({ error: "INVALID_EDGE_ID" });
    const db = await getDb();
    if (!db) return res.status(503).json({ error: "DATABASE_UNAVAILABLE" });
    const updated = await db.execute(sql`UPDATE smart_edge_connections
      SET connection_state = 'APPROVED', approved_by = ${owner.user.id}, approved_at = ${Date.now()},
          suspended_at = NULL, updated_at = ${Date.now()}
      WHERE tenant_id = ${owner.tenantId} AND edge_id = ${edgeId} AND connection_state = 'PENDING_APPROVAL'
      RETURNING edge_id`);
    if (!updated.rows[0]) return res.status(409).json({ error: "EDGE_NOT_PENDING_OR_NOT_FOUND" });
    await auditEdge(owner.tenantId, edgeId, "OWNER", String(owner.user.id), "EDGE_APPROVED", {});
    return res.status(200).json({ edgeId, connectionState: "APPROVED" });
  });

  app.post("/api/smart-edge/registrations/:edgeId/suspend", async (req, res) => {
    noStore(res);
    const owner = await ownerSession(req, res);
    if (!owner) return res.status(401).json({ error: "OWNER_SESSION_REQUIRED" });
    const edgeId = req.params.edgeId;
    if (!validEdgeId(edgeId)) return res.status(400).json({ error: "INVALID_EDGE_ID" });
    const db = await getDb();
    if (!db) return res.status(503).json({ error: "DATABASE_UNAVAILABLE" });
    const updated = await db.execute(sql`UPDATE smart_edge_connections
      SET connection_state = 'SUSPENDED', suspended_at = ${Date.now()}, updated_at = ${Date.now()}
      WHERE tenant_id = ${owner.tenantId} AND edge_id = ${edgeId} AND connection_state = 'APPROVED'
      RETURNING edge_id`);
    if (!updated.rows[0]) return res.status(409).json({ error: "EDGE_NOT_ACTIVE_OR_NOT_FOUND" });
    await auditEdge(owner.tenantId, edgeId, "OWNER", String(owner.user.id), "EDGE_SUSPENDED", {});
    return res.status(200).json({ edgeId, connectionState: "SUSPENDED" });
  });

  app.post("/api/smart-edge/registrations/:edgeId/revoke", async (req, res) => {
    noStore(res);
    const owner = await ownerSession(req, res);
    if (!owner) return res.status(401).json({ error: "OWNER_SESSION_REQUIRED" });
    const edgeId = req.params.edgeId;
    if (!validEdgeId(edgeId)) return res.status(400).json({ error: "INVALID_EDGE_ID" });
    const db = await getDb();
    if (!db) return res.status(503).json({ error: "DATABASE_UNAVAILABLE" });
    const updated = await db.execute(sql`UPDATE smart_edge_connections
      SET connection_state = 'REVOKED', revoked_at = ${Date.now()}, updated_at = ${Date.now()}
      WHERE tenant_id = ${owner.tenantId} AND edge_id = ${edgeId} AND connection_state <> 'REVOKED'
      RETURNING edge_id`);
    if (!updated.rows[0]) return res.status(409).json({ error: "EDGE_ALREADY_REVOKED_OR_NOT_FOUND" });
    await auditEdge(owner.tenantId, edgeId, "OWNER", String(owner.user.id), "EDGE_REVOKED", {});
    return res.status(200).json({ edgeId, connectionState: "REVOKED" });
  });

  app.post("/api/smart-edge/registrations/:edgeId/rotate-key", async (req, res) => {
    noStore(res);
    const owner = await ownerSession(req, res);
    if (!owner) return res.status(401).json({ error: "OWNER_SESSION_REQUIRED" });
    const edgeId = req.params.edgeId;
    if (!validEdgeId(edgeId)) return res.status(400).json({ error: "INVALID_EDGE_ID" });
    const db = await getDb();
    if (!db) return res.status(503).json({ error: "DATABASE_UNAVAILABLE" });
    const credential = createEdgeCredential();
    const updated = await db.execute(sql`UPDATE smart_edge_connections
      SET credential_hash = ${credential.hash}, credential_hint = ${credential.hint}, updated_at = ${Date.now()}
      WHERE tenant_id = ${owner.tenantId} AND edge_id = ${edgeId} AND connection_state <> 'REVOKED'
      RETURNING edge_id, connection_state`);
    const row = updated.rows[0] as { edge_id?: string; connection_state?: string } | undefined;
    if (!row) return res.status(409).json({ error: "EDGE_REVOKED_OR_NOT_FOUND" });
    await auditEdge(owner.tenantId, edgeId, "OWNER", String(owner.user.id), "EDGE_CREDENTIAL_ROTATED", {
      credentialHint: credential.hint,
    });
    return res.status(200).json({
      edgeId,
      connectionState: row.connection_state,
      edgeCredential: credential.value,
      credentialHint: credential.hint,
    });
  });

  app.get("/api/smart-edge/status/:edgeId", async (req, res) => {
    noStore(res);
    const key = secretFrom(req);
    if (!key) return res.status(401).json({ error: "EDGE_CREDENTIAL_REQUIRED" });
    const edge = await edgeSession(req.params.edgeId, key);
    if (!edge || !hasValidDeviceSignature(req, edge)) return res.status(401).json({ error: "EDGE_DEVICE_AUTHENTICATION_INVALID" });
    if (edge.connection_state === "REVOKED") return res.status(403).json({ error: "EDGE_REVOKED" });
    const db = await getDb();
    if (!db) return res.status(503).json({ error: "DATABASE_UNAVAILABLE" });
    await db.execute(sql`UPDATE smart_edge_connections SET last_seen_at = ${Date.now()}, updated_at = ${Date.now()}
      WHERE tenant_id = ${edge.tenant_id} AND edge_id = ${edge.edge_id}`);
    return res.status(200).json({
      edgeId: edge.edge_id,
      connectionState: edge.connection_state,
      expectedNextSequence: Number(edge.latest_sequence) + 1,
    });
  });

  app.post("/api/smart-edge/batches", async (req, res) => {
    noStore(res);
    const key = secretFrom(req);
    if (!key) return res.status(401).json({ error: "EDGE_CREDENTIAL_REQUIRED" });
    const requestedEdgeId = req.body && typeof req.body === "object" ? (req.body as Record<string, unknown>).edgeId : null;
    if (!validEdgeId(requestedEdgeId)) return res.status(400).json({ error: "INVALID_EDGE_BATCH" });
    const edge = await edgeSession(requestedEdgeId, key);
    if (!edge || !hasValidDeviceSignature(req, edge)) return res.status(401).json({ error: "EDGE_DEVICE_AUTHENTICATION_INVALID" });
    if (!(await requireLegalAdmission(edge.tenant_id, res))) return;

    const parsed = parseBatch(req);
    if (!parsed.success) return res.status(400).json({ error: "INVALID_EDGE_BATCH" });
    const input = parsed.data;
    if (edge.connection_state !== "APPROVED") {
      await quarantineEdge(edge.tenant_id, edge.edge_id, input.sequence, "EDGE_NOT_APPROVED", input, {
        connectionState: edge.connection_state,
      });
      return res.status(403).json({ error: "EDGE_NOT_APPROVED" });
    }
    if (edge.sector_code !== input.sectorCode || edge.source_fingerprint !== input.sourceFingerprint) {
      await quarantineEdge(edge.tenant_id, edge.edge_id, input.sequence, "EDGE_SOURCE_BINDING_MISMATCH", input, {});
      return res.status(409).json({ error: "EDGE_SOURCE_BINDING_MISMATCH" });
    }

    const fingerprint = batchFingerprint(input);
    const seenExternalIds = new Set<string>();
    let totalBytes = 0;
    for (const record of input.records) {
      if (seenExternalIds.has(record.externalId)) {
        await quarantineEdge(edge.tenant_id, edge.edge_id, input.sequence, "EDGE_DUPLICATE_EXTERNAL_ID", input, {
          externalId: record.externalId,
        });
        return res.status(400).json({ error: "EDGE_DUPLICATE_EXTERNAL_ID" });
      }
      seenExternalIds.add(record.externalId);
      const bytes = Buffer.byteLength(stableJson(record.rawPayload));
      totalBytes += bytes;
      if (bytes > MAX_RAW_RECORD_BYTES || totalBytes > MAX_BATCH_BYTES) {
        await quarantineEdge(edge.tenant_id, edge.edge_id, input.sequence, "EDGE_PAYLOAD_LIMIT", input, {
          maxRecordBytes: MAX_RAW_RECORD_BYTES,
          maxBatchBytes: MAX_BATCH_BYTES,
        });
        return res.status(413).json({ error: "EDGE_PAYLOAD_LIMIT" });
      }
    }

    const db = await getDb();
    if (!db) return res.status(503).json({ error: "DATABASE_UNAVAILABLE" });
    const existing = await db.execute(sql`SELECT batch_fingerprint, intake_batch_id, acceptance_state
      FROM smart_edge_batches WHERE tenant_id = ${edge.tenant_id} AND edge_id = ${edge.edge_id}
      AND edge_sequence = ${input.sequence} LIMIT 1`);
    const previous = existing.rows[0] as { batch_fingerprint: string; intake_batch_id: string | null; acceptance_state: string } | undefined;
    if (previous) {
      if (previous.batch_fingerprint === fingerprint) {
        return res.status(200).json({
          status: "IDEMPOTENT",
          intakeBatchId: previous.intake_batch_id,
          acceptanceState: previous.acceptance_state,
        });
      }
      await quarantineEdge(edge.tenant_id, edge.edge_id, input.sequence, "EDGE_SEQUENCE_REPLAY_MISMATCH", input, {});
      return res.status(409).json({ error: "EDGE_SEQUENCE_REPLAY_MISMATCH" });
    }
    if (input.sequence !== Number(edge.latest_sequence) + 1) {
      await quarantineEdge(edge.tenant_id, edge.edge_id, input.sequence, "EDGE_SEQUENCE_GAP_OR_REORDER", input, {
        expectedNextSequence: Number(edge.latest_sequence) + 1,
      });
      return res.status(409).json({ error: "EDGE_SEQUENCE_GAP_OR_REORDER", expectedNextSequence: Number(edge.latest_sequence) + 1 });
    }

    const intakeBatchId = `EDGE-${edge.edge_id.slice(0, 8)}-${input.sequence}-${fingerprint.slice(0, 12)}`;
    try {
      await db.transaction(async tx => {
        const locked = await tx.execute(sql`SELECT latest_sequence, connection_state FROM smart_edge_connections
          WHERE tenant_id = ${edge.tenant_id} AND edge_id = ${edge.edge_id} FOR UPDATE`);
        const current = locked.rows[0] as { latest_sequence: number; connection_state: string } | undefined;
        if (!current || current.connection_state !== "APPROVED" || input.sequence !== Number(current.latest_sequence) + 1) {
          throw new Error("EDGE_SEQUENCE_CHANGED_DURING_RECEIPT");
        }
        const checkpoint = { lastOrdinal: input.records.length, state: "STAGED", smartEdge: input.checkpoint };
        await tx.execute(sql`INSERT INTO intake_batches
          (batch_id, tenant_id, source_id, sector_code, status, mapping_version, source_checksum,
           expected_record_count, staged_record_count, created_by, checkpoint)
          VALUES (${intakeBatchId}, ${edge.tenant_id}, ${`SMART_EDGE:${edge.edge_id}`}, ${input.sectorCode},
           'STAGED', 1, ${fingerprint}, ${input.records.length}, ${input.records.length},
           ${edge.registered_by}, ${JSON.stringify(checkpoint)}::jsonb)`);
        for (let index = 0; index < input.records.length; index += 1) {
          const record = input.records[index]!;
          const recordChecksum = sha256(record.rawPayload);
          const provenance = {
            acquisitionLayer: "HRB_SMART_EDGE",
            edgeId: edge.edge_id,
            edgeSequence: input.sequence,
            sourceFingerprint: input.sourceFingerprint,
            sourceCursor: record.sourceCursor,
            occurredAt: record.occurredAt ?? null,
            receivedAt: new Date().toISOString(),
          };
          await tx.execute(sql`INSERT INTO intake_staging_records
            (tenant_id, batch_id, record_ordinal, external_id, entity_type, checksum,
             raw_payload, provenance, status, validation_errors)
            VALUES (${edge.tenant_id}, ${intakeBatchId}, ${index + 1}, ${record.externalId},
             ${record.entityType}, ${recordChecksum}, ${JSON.stringify(record.rawPayload)}::jsonb,
             ${JSON.stringify(provenance)}::jsonb, 'RAW', '[]'::jsonb)`);
        }
        await tx.execute(sql`INSERT INTO smart_edge_batches
          (tenant_id, edge_id, intake_batch_id, edge_sequence, batch_fingerprint,
           source_checkpoint, record_count, acceptance_state, staged_at)
          VALUES (${edge.tenant_id}, ${edge.edge_id}, ${intakeBatchId}, ${input.sequence},
           ${fingerprint}, ${JSON.stringify(input.checkpoint)}::jsonb, ${input.records.length},
           'STAGED', ${Date.now()})`);
        await tx.execute(sql`UPDATE smart_edge_connections
          SET latest_sequence = ${input.sequence}, last_seen_at = ${Date.now()}, updated_at = ${Date.now()}
          WHERE tenant_id = ${edge.tenant_id} AND edge_id = ${edge.edge_id}`);
        await tx.execute(sql`INSERT INTO smart_edge_audit_log
          (tenant_id, edge_id, actor_type, actor_reference, action, correlation_id, detail)
          VALUES (${edge.tenant_id}, ${edge.edge_id}, 'EDGE', ${edge.edge_id}, 'RAW_BATCH_STAGED',
          ${correlationId()}, ${JSON.stringify({ intakeBatchId, sequence: input.sequence, recordCount: input.records.length, fingerprint })}::jsonb)`);
      });
    } catch {
      await quarantineEdge(edge.tenant_id, edge.edge_id, input.sequence, "EDGE_RECEIPT_CONFLICT", input, {});
      return res.status(409).json({ error: "EDGE_RECEIPT_CONFLICT" });
    }

    return res.status(202).json({
      status: "STAGED",
      intakeBatchId,
      nextSequence: input.sequence + 1,
      pipeline: "RAW_ONLY_AWAITING_MAPPING_AND_OWNER_APPROVAL",
    });
  });
}
