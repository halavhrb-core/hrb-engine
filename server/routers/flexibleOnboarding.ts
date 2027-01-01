import { randomUUID } from "node:crypto";
import { TRPCError } from "@trpc/server";
import { sql } from "drizzle-orm";
import { z } from "zod";
import { admittedEnterpriseProcedure, router } from "../_core/trpc";
import { getDb } from "../db";
import { createOneTimeMigrationPass, FLEXIBLE_MODES, FLEXIBLE_SECTORS, matchIdentity, normalized, sha256, validateChunk } from "../flexibleOnboarding/contracts";
import { issueMigrationObjectUpload } from "../flexibleOnboarding/objectStore";

const mode = z.enum(FLEXIBLE_MODES);
const sector = z.enum(FLEXIBLE_SECTORS);
const inputRow = z.object({
  externalId: z.string().trim().min(1).max(128), sku: z.string().trim().max(64).optional(), barcode: z.string().trim().max(64).optional(),
  partNumber: z.string().trim().max(128).optional(), oemNumber: z.string().trim().max(128).optional(), name: z.string().trim().min(2).max(255),
  brand: z.string().trim().max(128).optional(), category: z.string().trim().max(128).optional(), unit: z.string().trim().max(32).optional(),
  quantity: z.number().int().nonnegative(), costPrice: z.number().nonnegative().default(0), sellPrice: z.number().nonnegative().default(0),
  supplierName: z.string().trim().max(255).optional(), warehouseName: z.string().trim().max(128).optional(), packageSize: z.string().trim().max(64).optional(), variant: z.string().trim().max(128).optional(),
});

function requireAdmin(ctx: { user: { id: number; role?: string } | null | undefined }) {
  if (!ctx.user || ctx.user.role !== "admin") throw new TRPCError({ code: "FORBIDDEN", message: "BUSINESS_ADMIN_REQUIRED" });
  return ctx.user;
}
async function dbOrThrow() { const db = await getDb(); if (!db) throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "DATABASE_UNAVAILABLE" }); return db; }
function intakeSector(value: z.infer<typeof sector>) { return value === "SPARE_PARTS" ? "SPARE_PARTS" : value === "GROCERY" ? "GROCERY" : "UNIVERSAL_ENTERPRISE"; }
function entityType(value: z.infer<typeof sector>) { return value === "SPARE_PARTS" ? "SPARE_PART" : value === "GROCERY" ? "GROCERY_ITEM" : "INVENTORY_ITEM"; }

async function audit(db: any, tenantId: string, batchId: string, actorId: number, action: string, detail: Record<string, unknown>) {
  await db.execute(sql`INSERT INTO intake_audit_log (tenant_id, batch_id, action, actor_id, correlation_id, detail)
    VALUES (${tenantId}, ${batchId}, ${action}, ${actorId}, ${randomUUID()}, ${JSON.stringify(detail)}::jsonb)`);
}

async function ensureSupplier(db: any, tenantId: string, actorId: number, name?: string) {
  if (!name) return null;
  const existing = await db.execute(sql`SELECT id FROM suppliers WHERE tenant_id=${tenantId} AND lower(name)=lower(${name}) AND is_active=true LIMIT 1`);
  if (existing.rows[0]) return Number((existing.rows[0] as { id: number }).id);
  const inserted = await db.execute(sql`INSERT INTO suppliers (tenant_id,name) VALUES (${tenantId},${name}) RETURNING id`);
  await audit(db, tenantId, "FLEX-SUPPLIER", actorId, "FLEXIBLE_SUPPLIER_CREATED", { supplierName: name });
  return Number((inserted.rows[0] as { id: number }).id);
}
async function ensureWarehouse(db: any, tenantId: string, actorId: number, name?: string) {
  if (!name) return null;
  const existing = await db.execute(sql`SELECT id FROM warehouses WHERE tenant_id=${tenantId} AND lower(name)=lower(${name}) AND is_active=true LIMIT 1`);
  if (existing.rows[0]) return Number((existing.rows[0] as { id: number }).id);
  const code = `WH-${sha256(`${tenantId}|${name}`).slice(0, 10)}`;
  const inserted = await db.execute(sql`INSERT INTO warehouses (tenant_id,name,code) VALUES (${tenantId},${name},${code}) RETURNING id`);
  await audit(db, tenantId, "FLEX-WAREHOUSE", actorId, "FLEXIBLE_WAREHOUSE_CREATED", { warehouseName: name });
  return Number((inserted.rows[0] as { id: number }).id);
}

export const flexibleOnboardingRouter = router({
  /** The only user-facing choice: create, guided fill, or migration. */
  start: admittedEnterpriseProcedure("inventory", "inventory").input(z.object({ mode, sector, idempotencyKey: z.string().trim().min(16).max(128) })).mutation(async ({ ctx, input }) => {
    const actor = requireAdmin(ctx);
    const db = await dbOrThrow();
    const key = sha256(input.idempotencyKey);
    return db.transaction(async tx => {
      // A row lock cannot protect a key that does not exist yet. Serialize the
      // lookup and both inserts for this tenant/key, including the audit receipt.
      await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${"hrb:flex:start:" + ctx.tenantId + ":" + key}, 0))`);
      const previous = await tx.execute(sql`
        SELECT r.run_id, r.intake_batch_id, r.mode, r.sector_code, r.state, r.archived_at, b.status AS batch_status
        FROM flexible_onboarding_runs r
        JOIN intake_batches b ON b.tenant_id=r.tenant_id AND b.batch_id=r.intake_batch_id
        WHERE r.tenant_id=${ctx.tenantId} AND r.idempotency_key=${key}
        FOR UPDATE OF r, b`);
      const row = previous.rows[0] as {
        run_id: string; intake_batch_id: string; mode: string; sector_code: string;
        state: string; archived_at: Date | null; batch_status: string;
      } | undefined;
      if (row) {
        if (row.mode !== input.mode || row.sector_code !== input.sector) {
          throw new TRPCError({ code: "CONFLICT", message: "FLEXIBLE_IDEMPOTENCY_CONFLICT" });
        }
        if (row.archived_at || !["DRAFT", "STAGING", "REVIEW_REQUIRED"].includes(row.state)
            || !["DISCOVERED", "STAGED", "DRY_RUN_COMPLETE"].includes(row.batch_status)) {
          throw new TRPCError({ code: "CONFLICT", message: "FLEXIBLE_RUN_CLOSED" });
        }
        return { runId: row.run_id, intakeBatchId: row.intake_batch_id, state: row.state, idempotent: true as const };
      }

      // Migration 0033 does not admit UNIVERSAL_ENTERPRISE intake batches.
      // Never mislabel generic inventory as a different business sector.
      if (input.sector === "GENERIC_INVENTORY") {
        throw new TRPCError({ code: "PRECONDITION_FAILED", message: "FLEXIBLE_SECTOR_UNAVAILABLE" });
      }
      const runId = randomUUID();
      const batchId = `FLEX-${runId}`;
      const sourceId = `FLEX-${input.mode}`;
      await tx.execute(sql`INSERT INTO intake_batches (batch_id,tenant_id,source_id,sector_code,status,source_checksum,checkpoint,created_by)
        VALUES (${batchId},${ctx.tenantId},${sourceId},${intakeSector(input.sector)},'DISCOVERED',${sha256({ runId, mode: input.mode, sector: input.sector })},${JSON.stringify({ state: "DISCOVERED", lastOrdinal: 0, mode: input.mode })}::jsonb,${actor.id})`);
      await tx.execute(sql`INSERT INTO flexible_onboarding_runs (run_id,tenant_id,mode,sector_code,state,intake_batch_id,idempotency_key,created_by,updated_by)
        VALUES (${runId},${ctx.tenantId},${input.mode},${input.sector},'DRAFT',${batchId},${key},${actor.id},${actor.id})`);
      await audit(tx, ctx.tenantId, batchId, actor.id, "FLEXIBLE_ONBOARDING_STARTED", { runId, mode: input.mode, sector: input.sector });
      return { runId, intakeBatchId: batchId, state: "DRAFT" as const, idempotent: false as const };
    });
  }),

  /** Same staged landing zone for quick manual fill, barcode lookup results, paste, CSV/XLSX extraction, or migration chunks. */
  stageRows: admittedEnterpriseProcedure("inventory", "inventory").input(z.object({ runId: z.string().uuid(), rows: z.array(inputRow).min(1).max(1000) })).mutation(async ({ ctx, input }) => {
    const actor = requireAdmin(ctx);
    const db = await dbOrThrow();
    return db.transaction(async tx => {
      // Take the same run lock as apply/rollback before allocating ordinals.
      // Lock the linked batch too, not an aggregate or an empty set of rows.
      const runs = await tx.execute(sql`
        SELECT r.intake_batch_id, r.sector_code, r.state, r.archived_at, b.status AS batch_status
        FROM flexible_onboarding_runs r
        JOIN intake_batches b ON b.tenant_id=r.tenant_id AND b.batch_id=r.intake_batch_id
        WHERE r.tenant_id=${ctx.tenantId} AND r.run_id=${input.runId}
        FOR UPDATE OF r, b`);
      const run = runs.rows[0] as {
        intake_batch_id: string; sector_code: z.infer<typeof sector>; state: string;
        archived_at: Date | null; batch_status: string;
      } | undefined;
      if (!run) throw new TRPCError({ code: "NOT_FOUND", message: "FLEXIBLE_RUN_NOT_FOUND" });
      if (run.archived_at || !["DRAFT", "STAGING", "REVIEW_REQUIRED"].includes(run.state)
          || !["DISCOVERED", "STAGED", "DRY_RUN_COMPLETE"].includes(run.batch_status)) {
        throw new TRPCError({ code: "CONFLICT", message: "FLEXIBLE_RUN_CLOSED" });
      }
      const intakeBatchId = run.intake_batch_id;
      const ordinalState = await tx.execute(sql`
        SELECT coalesce(max(record_ordinal), 0)::int AS last_ordinal
        FROM intake_staging_records WHERE tenant_id=${ctx.tenantId} AND batch_id=${intakeBatchId}`);
      let lastOrdinal = Number(ordinalState.rows[0]?.last_ordinal ?? 0);
      let staged = 0;
      let duplicate = 0;
      // inputRow rejects negative quantities before this transaction.
      const quarantined = 0;
      for (const row of input.rows) {
        const payload = { ...row, sku: row.sku || row.partNumber || row.barcode || row.externalId };
        const checksum = sha256(payload);
        const inserted = await tx.execute(sql`
          INSERT INTO intake_staging_records
            (tenant_id,batch_id,record_ordinal,external_id,entity_type,checksum,raw_payload,normalized_payload,provenance,status,validation_errors)
          VALUES (${ctx.tenantId},${intakeBatchId},${lastOrdinal + 1},${row.externalId},${entityType(run.sector_code)},${checksum},
            ${JSON.stringify(payload)}::jsonb,${JSON.stringify(payload)}::jsonb,${JSON.stringify({ mode: "FLEXIBLE", runId: input.runId })}::jsonb,'VALID','[]'::jsonb)
          ON CONFLICT (tenant_id,batch_id,external_id) DO NOTHING RETURNING id`);
        if (inserted.rows.length) {
          lastOrdinal += 1;
          staged += 1;
          continue;
        }
        const existing = await tx.execute(sql`
          SELECT checksum FROM intake_staging_records
          WHERE tenant_id=${ctx.tenantId} AND batch_id=${intakeBatchId} AND external_id=${row.externalId}
          FOR UPDATE`);
        if (existing.rows[0]?.checksum !== checksum) {
          throw new TRPCError({ code: "CONFLICT", message: "FLEXIBLE_ROW_CONFLICT" });
        }
        duplicate += 1;
      }
      if (staged > 0) {
        await tx.execute(sql`
          UPDATE intake_batches SET status='DRY_RUN_COMPLETE',
            staged_record_count=(SELECT count(*) FROM intake_staging_records WHERE tenant_id=${ctx.tenantId} AND batch_id=${intakeBatchId}),
            valid_record_count=(SELECT count(*) FROM intake_staging_records WHERE tenant_id=${ctx.tenantId} AND batch_id=${intakeBatchId} AND status='VALID'),
            quarantined_record_count=(SELECT count(*) FROM intake_staging_records WHERE tenant_id=${ctx.tenantId} AND batch_id=${intakeBatchId} AND status='QUARANTINED'),
            checkpoint=${JSON.stringify({ state: "DRY_RUN_COMPLETE", lastOrdinal })}::jsonb,updated_at=${Date.now()}
          WHERE tenant_id=${ctx.tenantId} AND batch_id=${intakeBatchId}`);
        await tx.execute(sql`
          UPDATE flexible_onboarding_runs SET state='REVIEW_REQUIRED',
            checkpoint=${JSON.stringify({ state: "REVIEW_REQUIRED", lastOrdinal })}::jsonb,updated_by=${actor.id},updated_at=now()
          WHERE tenant_id=${ctx.tenantId} AND run_id=${input.runId}`);
      }
      await audit(tx, ctx.tenantId, intakeBatchId, actor.id, "FLEXIBLE_ROWS_STAGED", { staged, duplicate, quarantined });
      return { staged, duplicate, quarantined, intakeBatchId };
    });
  }),

  /** Conservative global identity lookup; ambiguity is a review outcome, never an automatic merge. */
  matchCatalog: admittedEnterpriseProcedure("inventory", "inventory").input(z.object({ sector, primary: z.string().max(128).optional(), secondary: z.string().max(128).optional(), barcode: z.string().max(64).optional(), name: z.string().max(255).optional(), brand: z.string().max(128).optional() })).query(async ({ input }) => {
    const db = await dbOrThrow();
    const candidates = input.sector === "SPARE_PARTS"
      ? await db.execute(sql`SELECT global_part_id::text AS id,normalized_part_number AS primary,normalized_oem_number AS secondary,barcode,display_name AS name,brand FROM global_automotive_parts_master LIMIT 100`)
      : await db.execute(sql`SELECT global_product_id::text AS id,coalesce(normalized_gtin,normalized_name) AS primary,normalized_package_size AS secondary,normalized_gtin AS barcode,normalized_name AS name,normalized_brand AS brand FROM global_grocery_products_master LIMIT 100`);
    return matchIdentity(input, candidates.rows as any[]);
  }),

  /** Applies only approved, nonnegative inventory/catalog/supplier records; journals and payments are intentionally absent. */
  applyRun: admittedEnterpriseProcedure("inventory", "inventory").input(z.object({ runId: z.string().uuid(), approvalReference: z.string().min(3).max(128) })).mutation(async ({ ctx, input }) => {
    const actor = requireAdmin(ctx); const db = await dbOrThrow();
    return db.transaction(async (tx: any) => {
      const found = await tx.execute(sql`SELECT intake_batch_id,sector_code,state FROM flexible_onboarding_runs WHERE tenant_id=${ctx.tenantId} AND run_id=${input.runId} FOR UPDATE`);
      const run = found.rows[0] as { intake_batch_id: string; sector_code: z.infer<typeof sector>; state: string } | undefined;
      if (!run) throw new TRPCError({ code: "NOT_FOUND", message: "FLEXIBLE_RUN_NOT_FOUND" });
      if (run.state === "APPLIED") return { runId: input.runId, idempotent: true as const, written: 0, acceptedExisting: 0 };
      if (run.state !== "REVIEW_REQUIRED") throw new TRPCError({ code: "PRECONDITION_FAILED", message: "FLEXIBLE_REVIEW_REQUIRED" });
      const rows = await tx.execute(sql`SELECT id,external_id,checksum,normalized_payload FROM intake_staging_records WHERE tenant_id=${ctx.tenantId} AND batch_id=${run.intake_batch_id} AND status='VALID' ORDER BY record_ordinal FOR UPDATE`);
      if (!rows.rows.length) throw new TRPCError({ code: "PRECONDITION_FAILED", message: "NO_VALID_FLEXIBLE_ROWS" });
      let written = 0; let acceptedExisting = 0;
      for (const record of rows.rows as Array<{ id: number; external_id: string; checksum: string; normalized_payload: any }>) {
        const value = record.normalized_payload ?? {}; const supplierId = await ensureSupplier(tx, ctx.tenantId, actor.id, value.supplierName); const warehouseId = await ensureWarehouse(tx, ctx.tenantId, actor.id, value.warehouseName);
        let localId = 0; let localType = ""; let created = false; let globalPartId: string | null = null; let globalProductId: string | null = null;
        if (run.sector_code === "SPARE_PARTS") {
          const partNumber = normalized(value.partNumber || value.sku || value.externalId); const identityHash = sha256({ partNumber, manufacturer: normalized(value.brand), oem: normalized(value.oemNumber), barcode: normalized(value.barcode) });
          const global = await tx.execute(sql`INSERT INTO global_automotive_parts_master (global_part_id,normalized_part_number,normalized_manufacturer,normalized_oem_number,barcode,display_name,brand,category,identity_hash) VALUES (${randomUUID()},${partNumber},${normalized(value.brand) || null},${normalized(value.oemNumber) || null},${normalized(value.barcode) || null},${value.name},${value.brand || null},${value.category || null},${identityHash}) ON CONFLICT (identity_hash) DO UPDATE SET updated_at=now() RETURNING global_part_id`);
          globalPartId = String((global.rows[0] as any).global_part_id);
          const inserted = await tx.execute(sql`INSERT INTO spare_parts (tenant_id,sku,barcode,original_part_number,alternate_part_number,name,brand,category,warehouse_id,quantity,cost_price,sell_price,supplier_id) VALUES (${ctx.tenantId},${partNumber},${value.barcode || null},${value.partNumber || null},${value.oemNumber || null},${value.name},${value.brand || null},${value.category || null},${warehouseId},${value.quantity},${value.costPrice || 0},${value.sellPrice || 0},${supplierId}) ON CONFLICT (tenant_id,sku) DO NOTHING RETURNING id`);
          if (inserted.rows[0]) { localId = Number((inserted.rows[0] as any).id); created = true; }
          else { const existing = await tx.execute(sql`SELECT id FROM spare_parts WHERE tenant_id=${ctx.tenantId} AND sku=${partNumber} LIMIT 1`); localId = Number((existing.rows[0] as any)?.id ?? 0); }
          localType = "spare_parts";
        } else if (run.sector_code === "GROCERY") {
          const gtin = normalized(value.barcode || value.externalId); const identityHash = sha256({ gtin, name: normalized(value.name), brand: normalized(value.brand), packageSize: normalized(value.packageSize), unit: normalized(value.unit), variant: normalized(value.variant) });
          const global = await tx.execute(sql`INSERT INTO global_grocery_products_master (global_product_id,normalized_gtin,normalized_name,normalized_brand,normalized_package_size,unit,variant,category,identity_hash) VALUES (${randomUUID()},${gtin || null},${normalized(value.name)},${normalized(value.brand) || null},${normalized(value.packageSize) || null},${value.unit || "piece"},${value.variant || null},${value.category || null},${identityHash}) ON CONFLICT (identity_hash) DO UPDATE SET updated_at=now() RETURNING global_product_id`);
          globalProductId = String((global.rows[0] as any).global_product_id);
          const barcode = gtin || `FLEX-${record.id}`;
          const inserted = await tx.execute(sql`INSERT INTO grocery_items (tenant_id,barcode,name,category,unit,warehouse_id,quantity,cost_price,sell_price,supplier_id) VALUES (${ctx.tenantId},${barcode},${value.name},${value.category || null},${value.unit || "piece"},${warehouseId},${value.quantity},${value.costPrice || 0},${value.sellPrice || 0},${supplierId}) ON CONFLICT (tenant_id,barcode) DO NOTHING RETURNING id`);
          if (inserted.rows[0]) { localId = Number((inserted.rows[0] as any).id); created = true; }
          else { const existing = await tx.execute(sql`SELECT id FROM grocery_items WHERE tenant_id=${ctx.tenantId} AND barcode=${barcode} LIMIT 1`); localId = Number((existing.rows[0] as any)?.id ?? 0); }
          localType = "grocery_items";
        } else {
          const sku = normalized(value.sku || value.externalId);
          const inserted = await tx.execute(sql`INSERT INTO inventory_items (tenant_id,warehouse_id,sku,barcode,name,category,unit,quantity,unit_cost,sell_price) VALUES (${ctx.tenantId},${warehouseId},${sku},${value.barcode || null},${value.name},${value.category || null},${value.unit || "piece"},${value.quantity},${value.costPrice || 0},${value.sellPrice || 0}) ON CONFLICT (tenant_id,sku) DO NOTHING RETURNING id`);
          if (inserted.rows[0]) { localId = Number((inserted.rows[0] as any).id); created = true; }
          else { const existing = await tx.execute(sql`SELECT id FROM inventory_items WHERE tenant_id=${ctx.tenantId} AND sku=${sku} LIMIT 1`); localId = Number((existing.rows[0] as any)?.id ?? 0); }
          localType = "inventory_items";
        }
        await tx.execute(sql`INSERT INTO tenant_catalog_bindings (binding_id,tenant_id,sector_code,global_part_id,global_product_id,local_entity_type,local_entity_id,source_batch_id,match_confidence,created_by) VALUES (${randomUUID()},${ctx.tenantId},${run.sector_code},${globalPartId},${globalProductId},${localType},${localId},${run.intake_batch_id},'MANUAL_CREATE',${actor.id}) ON CONFLICT (tenant_id,local_entity_type,local_entity_id) WHERE binding_status='ACTIVE' DO NOTHING`);
        if (created) await tx.execute(sql`INSERT INTO intake_canonical_writes (tenant_id,batch_id,staging_record_id,target_entity_type,target_entity_id,external_id,checksum) VALUES (${ctx.tenantId},${run.intake_batch_id},${record.id},${localType},${localId},${record.external_id},${record.checksum}) ON CONFLICT DO NOTHING`);
        await tx.execute(sql`UPDATE intake_staging_records SET status=${created ? "WRITTEN" : "ACCEPTED"},target_entity_type=${localType},target_entity_id=${localId},processed_at=${Date.now()},updated_at=${Date.now()} WHERE tenant_id=${ctx.tenantId} AND id=${record.id}`);
        if (created) written += 1; else acceptedExisting += 1;
      }
      await tx.execute(sql`UPDATE flexible_onboarding_runs SET state='APPLIED',checkpoint=${JSON.stringify({ state: "APPLIED" })}::jsonb,updated_by=${actor.id},updated_at=now() WHERE tenant_id=${ctx.tenantId} AND run_id=${input.runId}`);
      await tx.execute(sql`UPDATE intake_batches SET status='ACCEPTED',written_record_count=${written},accepted_by=${actor.id},accepted_at=${Date.now()},updated_at=${Date.now()} WHERE tenant_id=${ctx.tenantId} AND batch_id=${run.intake_batch_id}`);
      await audit(tx, ctx.tenantId, run.intake_batch_id, actor.id, "FLEXIBLE_CANONICAL_WRITER_APPLIED", { written, acceptedExisting, approvalReference: input.approvalReference });
      return { runId: input.runId, idempotent: false as const, written, acceptedExisting };
    });
  }),

  rollbackRun: admittedEnterpriseProcedure("inventory", "inventory").input(z.object({ runId: z.string().uuid(), reason: z.string().min(3).max(256) })).mutation(async ({ ctx, input }) => {
    const actor = requireAdmin(ctx); const db = await dbOrThrow();
    return db.transaction(async (tx: any) => {
      const result = await tx.execute(sql`SELECT intake_batch_id,state FROM flexible_onboarding_runs WHERE tenant_id=${ctx.tenantId} AND run_id=${input.runId} FOR UPDATE`);
      const run = result.rows[0] as { intake_batch_id?: string; state?: string } | undefined;
      if (!run?.intake_batch_id) throw new TRPCError({ code: "NOT_FOUND", message: "FLEXIBLE_RUN_NOT_FOUND" });
      if (run.state === "APPLIED") throw new TRPCError({ code: "PRECONDITION_FAILED", message: "POST_APPLY_ROLLBACK_REQUIRES_RECEIPT_REVIEW" });
      if (run.state === "ROLLED_BACK") return { runId: input.runId, idempotent: true as const };
      await tx.execute(sql`UPDATE flexible_onboarding_runs SET state='ROLLED_BACK',checkpoint=${JSON.stringify({ state: "ROLLED_BACK" })}::jsonb,updated_by=${actor.id},updated_at=now() WHERE tenant_id=${ctx.tenantId} AND run_id=${input.runId}`);
      await tx.execute(sql`UPDATE intake_batches SET status='ROLLED_BACK',rolled_back_by=${actor.id},rolled_back_at=${Date.now()},updated_at=${Date.now()} WHERE tenant_id=${ctx.tenantId} AND batch_id=${run.intake_batch_id}`);
      await audit(tx, ctx.tenantId, run.intake_batch_id, actor.id, "FLEXIBLE_PRE_APPLY_ROLLBACK", { reason: input.reason });
      return { runId: input.runId, idempotent: false as const };
    });
  }),

  issueMigrationPass: admittedEnterpriseProcedure("integrations", "integrations").input(z.object({ sector, ttlMinutes: z.number().int().min(5).max(60).default(15) })).mutation(async ({ ctx, input }) => {
    const actor = requireAdmin(ctx); const db = await dbOrThrow(); const issued = createOneTimeMigrationPass(); const expiresAt = new Date(Date.now() + input.ttlMinutes * 60_000).toISOString();
    await db.execute(sql`INSERT INTO one_time_migration_passes (pass_id,tenant_id,token_hash,token_hint,sector_code,expires_at,issued_by) VALUES (${issued.passId},${ctx.tenantId},${issued.tokenHash},${issued.tokenHint},${input.sector},${expiresAt}::timestamptz,${actor.id})`);
    return { passId: issued.passId, migrationPass: issued.token, expiresAt, uploadOnly: true as const, remoteDesktop: false as const, shellAccess: false as const };
  }),

  createManifest: admittedEnterpriseProcedure("integrations", "integrations").input(z.object({ passId: z.string().uuid(), runId: z.string().uuid(), manifestHash: z.string().regex(/^[a-f0-9]{64}$/i), sourceLabel: z.string().min(1).max(128), sourceType: z.enum(["BROWSER_UPLOAD", "LOCAL_IMPORTER"]), expectedChunks: z.number().int().min(1).max(1_000_000) })).mutation(async ({ ctx, input }) => {
    const actor = requireAdmin(ctx); const db = await dbOrThrow(); const manifestId = randomUUID();
    const result = await db.execute(sql`INSERT INTO migration_manifests (manifest_id,tenant_id,pass_id,run_id,manifest_hash,source_label,source_type,expected_chunks,status) SELECT ${manifestId},${ctx.tenantId},p.pass_id,r.run_id,${input.manifestHash},${input.sourceLabel},${input.sourceType},${input.expectedChunks},'UPLOADING' FROM one_time_migration_passes p JOIN flexible_onboarding_runs r ON r.tenant_id=p.tenant_id WHERE p.tenant_id=${ctx.tenantId} AND p.pass_id=${input.passId} AND p.status IN ('ISSUED','ACTIVE') AND p.expires_at>now() AND r.run_id=${input.runId} AND r.mode='SMART_MIGRATION_LAYER' RETURNING manifest_id`);
    if (!result.rows[0]) throw new TRPCError({ code: "PRECONDITION_FAILED", message: "MIGRATION_PASS_OR_RUN_INVALID" });
    await db.execute(sql`UPDATE one_time_migration_passes SET status='ACTIVE',updated_at=now() WHERE tenant_id=${ctx.tenantId} AND pass_id=${input.passId}`);
    await audit(db, ctx.tenantId, `FLEX-${input.runId}`.slice(0, 96), actor.id, "MIGRATION_MANIFEST_CREATED", { manifestId, sourceType: input.sourceType });
    return { manifestId, expectedChunks: input.expectedChunks, uploadOnly: true as const };
  }),

  acceptChunk: admittedEnterpriseProcedure("integrations", "integrations").input(z.object({ manifestId: z.string().uuid(), ordinal: z.number().int(), recordCount: z.number().int(), byteCount: z.number().int(), payloadHash: z.string(), objectReference: z.string().max(500).optional() })).mutation(async ({ ctx, input }) => {
    const actor = requireAdmin(ctx); validateChunk(input); const db = await dbOrThrow();
    const manifest = await db.execute(sql`SELECT expected_chunks,last_accepted_chunk,status FROM migration_manifests WHERE tenant_id=${ctx.tenantId} AND manifest_id=${input.manifestId} FOR UPDATE`);
    const row = manifest.rows[0] as { expected_chunks?: number; last_accepted_chunk?: number; status?: string } | undefined;
    if (!row || row.status !== "UPLOADING") throw new TRPCError({ code: "PRECONDITION_FAILED", message: "MIGRATION_MANIFEST_NOT_UPLOADING" });
    if (input.ordinal > Number(row.expected_chunks)) throw new TRPCError({ code: "BAD_REQUEST", message: "MIGRATION_CHUNK_OUT_OF_RANGE" });
    const existing = await db.execute(sql`SELECT chunk_hash FROM migration_manifest_chunks WHERE tenant_id=${ctx.tenantId} AND manifest_id=${input.manifestId} AND chunk_ordinal=${input.ordinal}`);
    if (existing.rows[0]) { if (String((existing.rows[0] as any).chunk_hash) === input.payloadHash) return { idempotent: true as const, nextOrdinal: Number(row.last_accepted_chunk) + 1 }; throw new TRPCError({ code: "CONFLICT", message: "MIGRATION_CHUNK_REPLAY_MISMATCH" }); }
    if (input.ordinal !== Number(row.last_accepted_chunk) + 1) throw new TRPCError({ code: "CONFLICT", message: "MIGRATION_CHUNK_SEQUENCE_GAP" });
    await db.transaction(async (tx: any) => { await tx.execute(sql`INSERT INTO migration_manifest_chunks (tenant_id,manifest_id,chunk_ordinal,chunk_hash,object_reference,record_count,byte_count) VALUES (${ctx.tenantId},${input.manifestId},${input.ordinal},${input.payloadHash},${input.objectReference || null},${input.recordCount},${input.byteCount})`); await tx.execute(sql`UPDATE migration_manifests SET last_accepted_chunk=${input.ordinal},status=${input.ordinal === Number(row.expected_chunks) ? "STAGED" : "UPLOADING"},updated_at=now() WHERE tenant_id=${ctx.tenantId} AND manifest_id=${input.manifestId}`); });
    return { idempotent: false as const, nextOrdinal: input.ordinal + 1 };
  }),

  issueChunkUpload: admittedEnterpriseProcedure("integrations", "integrations").input(z.object({ manifestId: z.string().uuid(), ordinal: z.number().int().min(1), contentType: z.enum(["text/csv", "application/json", "application/zip"]), contentLength: z.number().int().positive() })).mutation(async ({ ctx, input }) => {
    requireAdmin(ctx); const db = await dbOrThrow(); const exists = await db.execute(sql`SELECT 1 FROM migration_manifests WHERE tenant_id=${ctx.tenantId} AND manifest_id=${input.manifestId} AND status='UPLOADING'`); if (!exists.rows[0]) throw new TRPCError({ code: "NOT_FOUND", message: "MIGRATION_MANIFEST_NOT_FOUND" });
    return issueMigrationObjectUpload({ tenantId: ctx.tenantId, manifestId: input.manifestId, chunkOrdinal: input.ordinal, contentType: input.contentType, contentLength: input.contentLength });
  }),
});
