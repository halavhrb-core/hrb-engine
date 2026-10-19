import { randomUUID } from "node:crypto";
import { TRPCError } from "@trpc/server";
import { sql } from "drizzle-orm";
import { z } from "zod";
import { admittedEnterpriseProcedure, admittedTenantProcedure, router } from "../_core/trpc";
import { getDb } from "../db";
import { recordAuditEvent } from "../auth/auditRecorder";

const actionKeys = [
  "BRANCH_OPERATIONS_READ", "REQUEST_PURCHASE", "RECEIVE_PURCHASE",
  "DECLARE_SHIFT_CLOSE", "REVIEW_SHIFT_CLOSE", "REVIEW_STOCK", "MATCH_INVOICE",
  "REQUEST_PAYMENT", "REVIEW_DATA_EXCEPTION",
] as const;
const roleKeys = ["CASHIER_BUYER", "SHIFT_REVIEWER", "CENTRAL_ACCOUNTANT"] as const;
type ActionKey = (typeof actionKeys)[number];
type RoleKey = (typeof roleKeys)[number];
type ScopeRow = {
  scope_id: string; role_key: RoleKey; branch_id: number | null; warehouse_id: number | null;
  cash_drawer_ref: string | null; permitted_actions: unknown; request_limit: string | null;
};

function asActions(value: unknown): ActionKey[] {
  return Array.isArray(value) ? value.filter((entry): entry is ActionKey => actionKeys.includes(entry as ActionKey)) : [];
}
async function dbOrThrow() {
  const db = await getDb();
  if (!db) throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "DATABASE_UNAVAILABLE" });
  return db;
}
async function requireScope(
  ctx: { tenantId: string; user: { openId: string } }, action: ActionKey,
  target: { branchId?: number; warehouseId?: number; cashDrawerRef?: string; requestedAmount?: number },
  roles?: readonly RoleKey[],
): Promise<ScopeRow> {
  const db = await dbOrThrow();
  const result = await db.execute(sql`
    SELECT scope_id,role_key,branch_id,warehouse_id,cash_drawer_ref,permitted_actions,request_limit
    FROM retail_user_access_scopes
    WHERE tenant_id=${ctx.tenantId} AND user_open_id=${ctx.user.openId} AND status='ACTIVE'
      AND active_from <= now() AND (expires_at IS NULL OR expires_at > now())
  `);
  const scope = (result.rows as ScopeRow[]).find(row =>
    (!roles || roles.includes(row.role_key))
    && asActions(row.permitted_actions).includes(action)
    && (row.branch_id === null || target.branchId === undefined || row.branch_id === target.branchId)
    && (row.warehouse_id === null || target.warehouseId === undefined || row.warehouse_id === target.warehouseId)
    && (row.cash_drawer_ref === null || target.cashDrawerRef === undefined || row.cash_drawer_ref === target.cashDrawerRef)
    && (target.requestedAmount === undefined || row.request_limit === null || target.requestedAmount <= Number(row.request_limit)),
  );
  if (!scope) throw new TRPCError({ code: "FORBIDDEN", message: "RETAIL_OPERATION_SCOPE_FORBIDDEN" });
  return scope;
}
async function audit(ctx: { tenantId: string; user: { id: number } }, action: string, entityType: string, entityId: string, metadata: Record<string, unknown>) {
  await recordAuditEvent({ userId: ctx.user.id, tenantId: ctx.tenantId, action, entityType, entityId, metadata, auditStatus: "success" });
}
function purchaseNumber() { return `PO-${new Date().getFullYear()}-${randomUUID().slice(0, 8).toUpperCase()}`; }
function receiptNumber() { return `GRN-${new Date().getFullYear()}-${randomUUID().slice(0, 8).toUpperCase()}`; }

const purchaseLine = z.object({
  itemId: z.number().int().positive().optional(),
  description: z.string().trim().min(2).max(500),
  quantity: z.number().positive().max(1_000_000),
  expectedUnitCost: z.number().nonnegative().max(1_000_000),
});

export const retailPurchaseWorkflowRouter = router({
  createPurchaseRequest: admittedTenantProcedure
    .input(z.object({
      branchId: z.number().int().positive(), warehouseId: z.number().int().positive().optional(), supplierId: z.number().int().positive().optional(),
      reason: z.string().trim().min(3).max(1000), lines: z.array(purchaseLine).min(1).max(100), expiresInMinutes: z.number().int().min(5).max(1_440).default(240),
    }))
    .mutation(async ({ ctx, input }) => {
      const requestedAmount = input.lines.reduce((sum, line) => sum + (line.quantity * line.expectedUnitCost), 0);
      await requireScope(ctx, "REQUEST_PURCHASE", { branchId: input.branchId, warehouseId: input.warehouseId, requestedAmount }, ["CASHIER_BUYER"]);
      const db = await dbOrThrow(); const requestId = randomUUID(); const authorizationId = randomUUID(); const requestNumber = purchaseNumber();
      const expiresAt = new Date(Date.now() + input.expiresInMinutes * 60_000).toISOString();
      await db.transaction(async (tx: any) => {
        const branch = await tx.execute(sql`SELECT id FROM branches WHERE tenant_id=${ctx.tenantId} AND id=${input.branchId} AND is_active=true LIMIT 1`);
        if (!(branch.rows[0] as { id?: number } | undefined)?.id) throw new TRPCError({ code: "NOT_FOUND", message: "BRANCH_NOT_FOUND" });
        if (input.warehouseId) {
          const warehouse = await tx.execute(sql`SELECT id FROM warehouses WHERE tenant_id=${ctx.tenantId} AND id=${input.warehouseId} AND is_active=true LIMIT 1`);
          if (!(warehouse.rows[0] as { id?: number } | undefined)?.id) throw new TRPCError({ code: "NOT_FOUND", message: "WAREHOUSE_NOT_FOUND" });
        }
        if (input.supplierId) {
          const supplier = await tx.execute(sql`SELECT id FROM suppliers WHERE tenant_id=${ctx.tenantId} AND id=${input.supplierId} AND is_active=true LIMIT 1`);
          if (!(supplier.rows[0] as { id?: number } | undefined)?.id) throw new TRPCError({ code: "NOT_FOUND", message: "SUPPLIER_NOT_FOUND" });
        }
        for (const line of input.lines) if (line.itemId) {
          const item = await tx.execute(sql`SELECT id FROM inventory_items WHERE tenant_id=${ctx.tenantId} AND id=${line.itemId} AND is_active=true LIMIT 1`);
          if (!(item.rows[0] as { id?: number } | undefined)?.id) throw new TRPCError({ code: "NOT_FOUND", message: "INVENTORY_ITEM_NOT_FOUND" });
        }
        await tx.execute(sql`
          INSERT INTO retail_owner_authorizations
            (authorization_id,tenant_id,authorization_type,subject_ref,requested_by,requested_amount,requested_scope,reason,expires_at)
          VALUES (${authorizationId},${ctx.tenantId},'PURCHASE_REQUEST',${requestId},${ctx.user.id},${requestedAmount},${JSON.stringify({ branchId: input.branchId, warehouseId: input.warehouseId ?? null, requestNumber })}::jsonb,${input.reason},${expiresAt}::timestamptz)
        `);
        await tx.execute(sql`
          INSERT INTO retail_purchase_requests
            (request_id,tenant_id,request_number,branch_id,warehouse_id,supplier_id,requested_by,requested_amount,reason,owner_authorization_id)
          VALUES (${requestId},${ctx.tenantId},${requestNumber},${input.branchId},${input.warehouseId ?? null},${input.supplierId ?? null},${ctx.user.id},${requestedAmount},${input.reason},${authorizationId})
        `);
        for (const line of input.lines) await tx.execute(sql`
          INSERT INTO retail_purchase_request_lines (tenant_id,request_id,item_id,description,requested_quantity,expected_unit_cost)
          VALUES (${ctx.tenantId},${requestId},${line.itemId ?? null},${line.description},${line.quantity},${line.expectedUnitCost})
        `);
      });
      await audit(ctx, "retail_purchase_requested", "retail_purchase_request", requestId, { requestNumber, branchId: input.branchId, lineCount: input.lines.length, requestedAmount, ownerApproval: "PENDING" });
      return { requestId, requestNumber, authorizationId, requestedAmount, state: "PENDING_OWNER" as const, externalPayment: false as const };
    }),

  listMyPurchaseRequests: admittedTenantProcedure.query(async ({ ctx }) => {
    const db = await dbOrThrow();
    return (await db.execute(sql`
      SELECT request_id,request_number,branch_id,warehouse_id,supplier_id,requested_amount,reason,status,created_at,updated_at
      FROM retail_purchase_requests WHERE tenant_id=${ctx.tenantId} AND requested_by=${ctx.user.id}
      ORDER BY created_at DESC
    `)).rows;
  }),

  getMyPurchaseReceiptContext: admittedTenantProcedure
    .input(z.object({ requestId: z.string().uuid() }))
    .query(async ({ ctx, input }) => {
      const db = await dbOrThrow();
      const header = await db.execute(sql`
        SELECT p.request_id,p.request_number,p.branch_id,p.warehouse_id,p.requested_amount,p.status,
               a.state AS authorization_state,a.amount_limit
        FROM retail_purchase_requests p
        JOIN retail_owner_authorizations a
          ON a.tenant_id=p.tenant_id AND a.authorization_id=p.owner_authorization_id
        WHERE p.tenant_id=${ctx.tenantId}
          AND p.request_id=${input.requestId}
          AND p.requested_by=${ctx.user.id}
          AND p.status IN ('APPROVED','PARTIALLY_RECEIVED','RECEIVED')
        LIMIT 1
      `);
      const request = header.rows[0] as Record<string, unknown> | undefined;
      if (!request) throw new TRPCError({ code: "NOT_FOUND", message: "PURCHASE_REQUEST_NOT_RECEIVABLE" });
      await requireScope(ctx, "RECEIVE_PURCHASE", {
        branchId: Number(request.branch_id),
        warehouseId: request.warehouse_id == null ? undefined : Number(request.warehouse_id),
      }, ["CASHIER_BUYER"]);
      const lines = await db.execute(sql`
        SELECT line_id,item_id,description,requested_quantity,received_quantity,expected_unit_cost
        FROM retail_purchase_request_lines
        WHERE tenant_id=${ctx.tenantId} AND request_id=${input.requestId}
        ORDER BY line_id ASC
      `);
      return {
        ...request,
        lines: lines.rows.map((line: any) => ({
          ...line,
          remaining_quantity: Math.max(0, Number(line.requested_quantity) - Number(line.received_quantity)),
        })),
      };
    }),

  recordGoodsReceipt: admittedTenantProcedure
    .input(z.object({
      requestId: z.string().uuid(),
      supplierInvoiceRef: z.string().trim().min(3).max(128),
      idempotencyKey: z.string().uuid(),
      lines: z.array(z.object({ requestLineId: z.number().int().positive(), quantity: z.number().positive().max(1_000_000), actualUnitCost: z.number().nonnegative().max(1_000_000) })).min(1).max(100),
    }))
    .mutation(async ({ ctx, input }) => {
      const db = await dbOrThrow();
      const requestResult = await db.execute(sql`
        SELECT p.branch_id,p.warehouse_id,p.status,p.requested_by,p.request_number,a.state AS authorization_state,a.amount_limit
        FROM retail_purchase_requests p JOIN retail_owner_authorizations a ON a.tenant_id=p.tenant_id AND a.authorization_id=p.owner_authorization_id
        WHERE p.tenant_id=${ctx.tenantId} AND p.request_id=${input.requestId} LIMIT 1
      `);
      const request = requestResult.rows[0] as { branch_id?: number; warehouse_id?: number | null; status?: string; requested_by?: number; request_number?: string; authorization_state?: string; amount_limit?: string | null } | undefined;
      if (!request?.branch_id || request.authorization_state !== "APPROVED") throw new TRPCError({ code: "PRECONDITION_FAILED", message: "PURCHASE_REQUEST_NOT_APPROVED" });
      const lineIds = input.lines.map(line => line.requestLineId);
      if (new Set(lineIds).size !== lineIds.length) throw new TRPCError({ code: "BAD_REQUEST", message: "RECEIPT_DUPLICATE_REQUEST_LINE" });
      const receivedAmount = input.lines.reduce((sum, line) => sum + line.quantity * line.actualUnitCost, 0);
      if (request.amount_limit === null || receivedAmount > Number(request.amount_limit)) throw new TRPCError({ code: "PRECONDITION_FAILED", message: "RECEIPT_EXCEEDS_OWNER_LIMIT" });
      await requireScope(ctx, "RECEIVE_PURCHASE", { branchId: request.branch_id, warehouseId: request.warehouse_id ?? undefined, requestedAmount: receivedAmount }, ["CASHIER_BUYER"]);
      const receiptId = randomUUID(); const receiptNo = receiptNumber();
      const replayBox: { value?: { receiptId: string; receiptNumber: string; state: string } } = {};
      await db.transaction(async (tx: any) => {
        // The advisory lock makes equal idempotency keys serialize before the
        // unique index is touched, so a retry returns the original receipt.
        await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${ctx.tenantId + ":" + input.idempotencyKey}))`);
        const replay = await tx.execute(sql`
          SELECT receipt_id,receipt_number,status,request_id,supplier_invoice_ref
          FROM retail_goods_receipts
          WHERE tenant_id=${ctx.tenantId} AND idempotency_key=${input.idempotencyKey}
          LIMIT 1
        `);
        const replayRow = replay.rows[0] as { receipt_id?: string; receipt_number?: string; status?: string; request_id?: string; supplier_invoice_ref?: string } | undefined;
        if (replayRow?.receipt_id) {
          if (replayRow.request_id !== input.requestId || replayRow.supplier_invoice_ref !== input.supplierInvoiceRef) {
            throw new TRPCError({ code: "CONFLICT", message: "IDEMPOTENCY_KEY_REUSED_WITH_DIFFERENT_RECEIPT" });
          }
          // A reused key must refer to identical line items and amounts, not merely the same invoice.
          const persisted = await tx.execute(sql`
            SELECT request_line_id,received_quantity,actual_unit_cost
            FROM retail_goods_receipt_lines
            WHERE tenant_id=${ctx.tenantId} AND receipt_id=${replayRow.receipt_id}
            ORDER BY request_line_id
          `);
          const persistedLines = persisted.rows as Array<{ request_line_id: number; received_quantity: string; actual_unit_cost: string }>;
          const incoming = [...input.lines].sort((a, b) => a.requestLineId - b.requestLineId);
          if (persistedLines.length !== incoming.length ||
              persistedLines.some((line, i) => Number(line.request_line_id) !== incoming[i].requestLineId ||
                Number(line.received_quantity) !== incoming[i].quantity ||
                Number(line.actual_unit_cost) !== incoming[i].actualUnitCost)) {
            throw new TRPCError({ code: "CONFLICT", message: "IDEMPOTENCY_KEY_REUSED_WITH_DIFFERENT_RECEIPT" });
          }
          replayBox.value = { receiptId: replayRow.receipt_id, receiptNumber: replayRow.receipt_number ?? "", state: replayRow.status ?? "PENDING_MATCH" };
          return;
        }
        // Serialize every receipt for a purchase request before reading existing
        // totals. A second partial delivery must be possible, but never exceed
        // the owner's cumulative money limit or the requested line quantities.
        const lockedPurchase = await tx.execute(sql`
          SELECT p.status,a.state AS authorization_state,a.amount_limit
          FROM retail_purchase_requests p
          JOIN retail_owner_authorizations a
            ON a.tenant_id=p.tenant_id AND a.authorization_id=p.owner_authorization_id
          WHERE p.tenant_id=${ctx.tenantId} AND p.request_id=${input.requestId}
          FOR UPDATE OF p,a
        `);
        const locked = lockedPurchase.rows[0] as { status?: string; authorization_state?: string; amount_limit?: string | null } | undefined;
        if (!["APPROVED", "PARTIALLY_RECEIVED"].includes(locked?.status ?? "") ||
            locked?.authorization_state !== "APPROVED") {
          throw new TRPCError({ code: "PRECONDITION_FAILED", message: "PURCHASE_REQUEST_NOT_APPROVED" });
        }
        const previousReceipts = await tx.execute(sql`
          SELECT coalesce(sum(received_amount),0)::numeric AS total
          FROM retail_goods_receipts
          WHERE tenant_id=${ctx.tenantId} AND request_id=${input.requestId}
        `);
        const previouslyReceived = Number((previousReceipts.rows[0] as { total?: string } | undefined)?.total ?? 0);
        if (locked?.amount_limit == null || !Number.isFinite(Number(locked.amount_limit)) ||
            previouslyReceived + receivedAmount > Number(locked.amount_limit)) {
          throw new TRPCError({ code: "PRECONDITION_FAILED", message: "RECEIPT_EXCEEDS_OWNER_LIMIT" });
        }
        const expectedLines = await tx.execute(sql`
          SELECT line_id,item_id,requested_quantity,received_quantity,expected_unit_cost
          FROM retail_purchase_request_lines WHERE tenant_id=${ctx.tenantId} AND request_id=${input.requestId} FOR UPDATE
        `);
        const byId = new Map((expectedLines.rows as Array<{ line_id: number; item_id: number | null; requested_quantity: string; received_quantity: string; expected_unit_cost: string }>).map(line => [Number(line.line_id), line]));
        if (input.lines.some(line => !byId.has(line.requestLineId))) throw new TRPCError({ code: "BAD_REQUEST", message: "RECEIPT_LINE_NOT_IN_PURCHASE_REQUEST" });
        for (const line of input.lines) {
          const expected = byId.get(line.requestLineId)!;
          if (Number(expected.received_quantity) + line.quantity > Number(expected.requested_quantity)) throw new TRPCError({ code: "PRECONDITION_FAILED", message: "RECEIPT_QUANTITY_EXCEEDS_REQUEST" });
        }
        await tx.execute(sql`
          INSERT INTO retail_goods_receipts (receipt_id,tenant_id,request_id,branch_id,warehouse_id,receipt_number,supplier_invoice_ref,idempotency_key,received_amount,received_by)
          VALUES (${receiptId},${ctx.tenantId},${input.requestId},${request.branch_id},${request.warehouse_id ?? null},${receiptNo},${input.supplierInvoiceRef},${input.idempotencyKey},${receivedAmount},${ctx.user.id})
        `);
        for (const line of input.lines) {
          await tx.execute(sql`
            INSERT INTO retail_goods_receipt_lines (tenant_id,receipt_id,request_line_id,received_quantity,actual_unit_cost)
            VALUES (${ctx.tenantId},${receiptId},${line.requestLineId},${line.quantity},${line.actualUnitCost})
          `);
          await tx.execute(sql`
            UPDATE retail_purchase_request_lines SET received_quantity=received_quantity+${line.quantity}
            WHERE tenant_id=${ctx.tenantId} AND line_id=${line.requestLineId}
          `);
        }
        const remaining = await tx.execute(sql`SELECT COUNT(*)::int AS open_lines FROM retail_purchase_request_lines WHERE tenant_id=${ctx.tenantId} AND request_id=${input.requestId} AND received_quantity < requested_quantity`);
        await tx.execute(sql`UPDATE retail_purchase_requests SET status=${Number((remaining.rows[0] as { open_lines?: number } | undefined)?.open_lines ?? 1) === 0 ? "RECEIVED" : "PARTIALLY_RECEIVED"},updated_at=now() WHERE tenant_id=${ctx.tenantId} AND request_id=${input.requestId}`);
      });
      if (replayBox.value) {
        return {
          receiptId: replayBox.value.receiptId,
          receiptNumber: replayBox.value.receiptNumber,
          state: replayBox.value.state,
          inventoryApplied: false as const,
          deduplicated: true as const,
        };
      }
      await audit(ctx, "retail_goods_received_pending_match", "retail_goods_receipt", receiptId, { requestId: input.requestId, receiptNumber: receiptNo, receivedAmount, lineCount: input.lines.length, idempotencyKey: input.idempotencyKey });
      return { receiptId, receiptNumber: receiptNo, state: "PENDING_MATCH" as const, inventoryApplied: false as const, deduplicated: false as const };
    }),

  listReceiptsForMatching: admittedTenantProcedure.query(async ({ ctx }) => {
    await requireScope(ctx, "MATCH_INVOICE", {}, ["CENTRAL_ACCOUNTANT"]); const db = await dbOrThrow();
    return (await db.execute(sql`
      SELECT receipt_id,request_id,branch_id,warehouse_id,receipt_number,supplier_invoice_ref,received_amount,status,received_at
      FROM retail_goods_receipts WHERE tenant_id=${ctx.tenantId} AND status='PENDING_MATCH'
      ORDER BY received_at ASC
    `)).rows;
  }),

  matchGoodsReceipt: admittedTenantProcedure
    .input(z.object({ receiptId: z.string().uuid(), decision: z.enum(["MATCH", "EXCEPTION"]), note: z.string().trim().max(1000).optional() }))
    .mutation(async ({ ctx, input }) => {
      const db = await dbOrThrow();
      const receiptResult = await db.execute(sql`
        SELECT r.receipt_id,r.request_id,r.branch_id,r.warehouse_id,r.received_by,r.received_amount,r.status,p.requested_amount
        FROM retail_goods_receipts r JOIN retail_purchase_requests p ON p.tenant_id=r.tenant_id AND p.request_id=r.request_id
        WHERE r.tenant_id=${ctx.tenantId} AND r.receipt_id=${input.receiptId} LIMIT 1
      `);
      const receipt = receiptResult.rows[0] as { receipt_id?: string; request_id?: string; branch_id?: number; warehouse_id?: number | null; received_by?: number; received_amount?: string; status?: string; requested_amount?: string } | undefined;
      if (!receipt?.receipt_id || !receipt.branch_id || receipt.status !== "PENDING_MATCH") throw new TRPCError({ code: "PRECONDITION_FAILED", message: "RECEIPT_NOT_MATCHABLE" });
      if (receipt.received_by === ctx.user.id) throw new TRPCError({ code: "FORBIDDEN", message: "RECEIVER_CANNOT_MATCH_OWN_RECEIPT" });
      await requireScope(ctx, "MATCH_INVOICE", { branchId: receipt.branch_id, warehouseId: receipt.warehouse_id ?? undefined }, ["CENTRAL_ACCOUNTANT"]);
      const mustBeException = Number(receipt.received_amount) > Number(receipt.requested_amount);
      const finalState = input.decision === "MATCH" && !mustBeException ? "MATCHED" : "MATCH_EXCEPTION";
      await db.transaction(async (tx: any) => {
        // Row-level lock and checked transition guarantee at-most-once inventory application.
        // Concurrent invoice match requests cannot both insert stock movements.
        const locked = await tx.execute(sql`
          SELECT status,received_by FROM retail_goods_receipts
          WHERE tenant_id=${ctx.tenantId} AND receipt_id=${input.receiptId}
          FOR UPDATE
        `);
        const lockedReceipt = locked.rows[0] as { status?: string; received_by?: number } | undefined;
        if (lockedReceipt?.status !== "PENDING_MATCH") {
          throw new TRPCError({ code: "PRECONDITION_FAILED", message: "RECEIPT_ALREADY_PROCESSED" });
        }
        if (lockedReceipt.received_by === ctx.user.id) {
          throw new TRPCError({ code: "FORBIDDEN", message: "RECEIVER_CANNOT_MATCH_OWN_RECEIPT" });
        }
        const transition = await tx.execute(sql`
          UPDATE retail_goods_receipts SET status=${finalState},reviewed_by=${ctx.user.id},reviewed_at=now(),updated_at=now()
          WHERE tenant_id=${ctx.tenantId} AND receipt_id=${input.receiptId} AND status='PENDING_MATCH'
          RETURNING receipt_id
        `);
        if (transition.rows.length !== 1) {
          throw new TRPCError({ code: "PRECONDITION_FAILED", message: "RECEIPT_ALREADY_PROCESSED" });
        }
        if (finalState === "MATCHED") {
          const lines = await tx.execute(sql`
            SELECT grl.received_quantity,grl.actual_unit_cost,prl.item_id
            FROM retail_goods_receipt_lines grl JOIN retail_purchase_request_lines prl ON prl.tenant_id=grl.tenant_id AND prl.line_id=grl.request_line_id
            WHERE grl.tenant_id=${ctx.tenantId} AND grl.receipt_id=${input.receiptId}
          `);
          for (const line of lines.rows as Array<{ received_quantity: string; actual_unit_cost: string; item_id: number | null }>) {
            if (!line.item_id) continue;
            await tx.execute(sql`UPDATE inventory_items SET quantity=quantity+${line.received_quantity},unit_cost=${line.actual_unit_cost},updated_at=now() WHERE tenant_id=${ctx.tenantId} AND id=${line.item_id}`);
            await tx.execute(sql`INSERT INTO inventory_movements (tenant_id,item_id,movement_type,quantity,reference,notes,created_by,warehouse_id,unit_cost,source_sector) VALUES (${ctx.tenantId},${line.item_id},'in',${line.received_quantity},${input.receiptId},${input.note ?? 'Three-way matched goods receipt'},${String(ctx.user.id)},${receipt.warehouse_id ?? null},${line.actual_unit_cost},'retail_purchase')`);
          }
        } else {
          await tx.execute(sql`UPDATE retail_purchase_requests SET status='MATCH_EXCEPTION',updated_at=now() WHERE tenant_id=${ctx.tenantId} AND request_id=${receipt.request_id}`);
        }
      });
      await audit(ctx, finalState === "MATCHED" ? "retail_receipt_matched" : "retail_receipt_match_exception", "retail_goods_receipt", input.receiptId, { requestId: receipt.request_id, inventoryApplied: finalState === "MATCHED" });
      return { receiptId: input.receiptId, state: finalState, inventoryApplied: finalState === "MATCHED", externalPayment: false as const };
    }),

  requestPaymentApproval: admittedTenantProcedure
    .input(z.object({ receiptId: z.string().uuid(), reason: z.string().trim().min(3).max(1000), expiresInMinutes: z.number().int().min(5).max(1_440).default(240) }))
    .mutation(async ({ ctx, input }) => {
      const db = await dbOrThrow();
      const receiptResult = await db.execute(sql`SELECT receipt_id,branch_id,warehouse_id,supplier_invoice_ref,received_amount,status,reviewed_by FROM retail_goods_receipts WHERE tenant_id=${ctx.tenantId} AND receipt_id=${input.receiptId} LIMIT 1`);
      const receipt = receiptResult.rows[0] as { receipt_id?: string; branch_id?: number; warehouse_id?: number | null; supplier_invoice_ref?: string; received_amount?: string; status?: string; reviewed_by?: number | null } | undefined;
      if (!receipt?.receipt_id || !receipt.branch_id || receipt.status !== "MATCHED" || receipt.reviewed_by !== ctx.user.id) throw new TRPCError({ code: "PRECONDITION_FAILED", message: "ONLY_MATCHING_ACCOUNTANT_CAN_REQUEST_PAYMENT" });
      const amount = Number(receipt.received_amount);
      await requireScope(ctx, "REQUEST_PAYMENT", { branchId: receipt.branch_id, warehouseId: receipt.warehouse_id ?? undefined, requestedAmount: amount }, ["CENTRAL_ACCOUNTANT"]);
      const paymentRequestId = randomUUID(); const authorizationId = randomUUID(); const expiresAt = new Date(Date.now() + input.expiresInMinutes * 60_000).toISOString();
      await db.transaction(async (tx: any) => {
        await tx.execute(sql`INSERT INTO retail_owner_authorizations (authorization_id,tenant_id,authorization_type,subject_ref,requested_by,requested_amount,requested_scope,reason,expires_at) VALUES (${authorizationId},${ctx.tenantId},'PAYMENT_RELEASE',${paymentRequestId},${ctx.user.id},${amount},${JSON.stringify({ receiptId: input.receiptId, branchId: receipt.branch_id })}::jsonb,${input.reason},${expiresAt}::timestamptz)`);
        await tx.execute(sql`INSERT INTO retail_payment_requests (payment_request_id,tenant_id,receipt_id,supplier_invoice_ref,amount,requested_by,owner_authorization_id) VALUES (${paymentRequestId},${ctx.tenantId},${input.receiptId},${receipt.supplier_invoice_ref},${amount},${ctx.user.id},${authorizationId})`);
      });
      await audit(ctx, "retail_payment_release_requested", "retail_payment_request", paymentRequestId, { receiptId: input.receiptId, amount, externalPayment: false });
      return { paymentRequestId, authorizationId, state: "PENDING_OWNER" as const, externalPayment: false as const };
    }),

  listPaymentRequests: admittedEnterpriseProcedure("accounting", "accounting").query(async ({ ctx }) => {
    const db = await dbOrThrow();
    return (await db.execute(sql`
      SELECT
        p.payment_request_id, p.supplier_invoice_ref, p.amount::text AS amount,
        p.status, p.created_at, r.receipt_number, q.request_number, q.currency,
        s.name AS supplier_name
      FROM retail_payment_requests p
      JOIN retail_goods_receipts r
        ON r.tenant_id=p.tenant_id AND r.receipt_id=p.receipt_id
      JOIN retail_purchase_requests q
        ON q.tenant_id=r.tenant_id AND q.request_id=r.request_id
      LEFT JOIN suppliers s
        ON s.tenant_id=q.tenant_id AND s.id=q.supplier_id
      WHERE p.tenant_id=${ctx.tenantId}
      ORDER BY p.created_at DESC
      LIMIT 200
    `)).rows;
  }),

  declareShiftClose: admittedTenantProcedure
    .input(z.object({ branchId: z.number().int().positive(), cashDrawerRef: z.string().trim().min(2).max(96), shiftRef: z.string().trim().min(2).max(96), declaredCash: z.number().nonnegative().max(10_000_000), declaredCard: z.number().nonnegative().max(10_000_000) }))
    .mutation(async ({ ctx, input }) => {
      await requireScope(ctx, "DECLARE_SHIFT_CLOSE", input, ["CASHIER_BUYER"]); const db = await dbOrThrow(); const closureId = randomUUID();
      try {
        await db.execute(sql`INSERT INTO retail_shift_closures (closure_id,tenant_id,branch_id,cash_drawer_ref,shift_ref,cashier_user_id,declared_cash,declared_card) VALUES (${closureId},${ctx.tenantId},${input.branchId},${input.cashDrawerRef},${input.shiftRef},${ctx.user.id},${input.declaredCash},${input.declaredCard})`);
      } catch { throw new TRPCError({ code: "CONFLICT", message: "SHIFT_ALREADY_DECLARED" }); }
      await audit(ctx, "retail_shift_declared", "retail_shift_closure", closureId, { branchId: input.branchId, cashDrawerRef: input.cashDrawerRef, shiftRef: input.shiftRef });
      return { closureId, state: "PENDING_REVIEW" as const };
    }),

  reviewShiftClose: admittedTenantProcedure
    .input(z.object({ closureId: z.string().uuid(), decision: z.enum(["REVIEWED", "DISPUTED"]), note: z.string().trim().min(3).max(1000) }))
    .mutation(async ({ ctx, input }) => {
      const db = await dbOrThrow(); const found = await db.execute(sql`SELECT closure_id,branch_id,cash_drawer_ref,cashier_user_id,status FROM retail_shift_closures WHERE tenant_id=${ctx.tenantId} AND closure_id=${input.closureId} LIMIT 1`);
      const closure = found.rows[0] as { closure_id?: string; branch_id?: number; cash_drawer_ref?: string; cashier_user_id?: number; status?: string } | undefined;
      if (!closure?.closure_id || !closure.branch_id || !closure.cash_drawer_ref || closure.status !== "PENDING_REVIEW") throw new TRPCError({ code: "PRECONDITION_FAILED", message: "SHIFT_CLOSURE_NOT_REVIEWABLE" });
      if (closure.cashier_user_id === ctx.user.id) throw new TRPCError({ code: "FORBIDDEN", message: "CASHIER_CANNOT_REVIEW_OWN_SHIFT" });
      await requireScope(ctx, "REVIEW_SHIFT_CLOSE", { branchId: closure.branch_id, cashDrawerRef: closure.cash_drawer_ref }, ["SHIFT_REVIEWER"]);
      await db.execute(sql`UPDATE retail_shift_closures SET status=${input.decision},reviewer_user_id=${ctx.user.id},reviewer_note=${input.note},reviewed_at=now(),updated_at=now() WHERE tenant_id=${ctx.tenantId} AND closure_id=${input.closureId} AND status='PENDING_REVIEW'`);
      await audit(ctx, `retail_shift_${input.decision.toLowerCase()}`, "retail_shift_closure", input.closureId, { branchId: closure.branch_id });
      return { closureId: input.closureId, state: input.decision };
    }),
});
