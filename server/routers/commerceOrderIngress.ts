import { createHash, randomUUID } from "node:crypto";
import { TRPCError } from "@trpc/server";
import { sql } from "drizzle-orm";
import { admittedTenantProcedure, router } from "../_core/trpc";
import { getDb } from "../db";
import {
  canonicalCommerceOrder,
  commerceOrderGrossTotal,
  syntheticCommerceOrderSchema,
} from "../../shared/commerce-order-contract";

function requireIntegrationManager(user: { role?: string }) {
  if (user.role !== "admin") {
    throw new TRPCError({ code: "FORBIDDEN", message: "INTEGRATION_MANAGER_REQUIRED" });
  }
}

function payloadHash(input: Parameters<typeof canonicalCommerceOrder>[0]) {
  return createHash("sha256").update(JSON.stringify(canonicalCommerceOrder(input))).digest("hex");
}

export const commerceOrderIngressRouter = router({
  stageSyntheticOrder: admittedTenantProcedure
    .input(syntheticCommerceOrderSchema)
    .mutation(async ({ ctx, input }) => {
      requireIntegrationManager(ctx.user);
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "DATABASE_UNAVAILABLE" });
      const fingerprint = payloadHash(input);
      const grossTotal = commerceOrderGrossTotal(input);
      const orderId = randomUUID();
      const result: { orderId?: string; deduplicated?: boolean } = {};

      await db.transaction(async (tx: any) => {
        await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${ctx.tenantId + ":" + input.connectionId + ":" + input.externalEventId}))`);
        const connection = await tx.execute(sql`
          SELECT id,status,last_check_result,is_enabled
          FROM integration_registry
          WHERE tenant_id=${ctx.tenantId} AND id=${input.connectionId} AND integration_type='salla'
          FOR SHARE
        `);
        const connected = connection.rows[0] as { id?: number; status?: string; last_check_result?: string; is_enabled?: boolean } | undefined;
        if (!connected?.id || connected.status !== "AUTH_VERIFIED" || connected.last_check_result !== "AUTH_OK_NO_SYNC") {
          throw new TRPCError({ code: "PRECONDITION_FAILED", message: "SALLA_IDENTITY_NOT_VERIFIED" });
        }
        // AUTH_OK_NO_SYNC proves only the account identity. This mutation is
        // deliberately synthetic and never upgrades the provider to live sync.
        const replay = await tx.execute(sql`
          SELECT order_id,payload_hash FROM retail_commerce_orders
          WHERE tenant_id=${ctx.tenantId} AND connection_id=${input.connectionId}
            AND external_event_id=${input.externalEventId} LIMIT 1
        `);
        const replayRow = replay.rows[0] as { order_id?: string; payload_hash?: string } | undefined;
        if (replayRow?.order_id) {
          if (replayRow.payload_hash !== fingerprint) {
            throw new TRPCError({ code: "CONFLICT", message: "COMMERCE_EVENT_REUSED_WITH_DIFFERENT_PAYLOAD" });
          }
          result.orderId = replayRow.order_id;
          result.deduplicated = true;
          return;
        }
        const sameOrder = await tx.execute(sql`
          SELECT order_id,payload_hash FROM retail_commerce_orders
          WHERE tenant_id=${ctx.tenantId} AND connection_id=${input.connectionId}
            AND external_order_id=${input.externalOrderId} LIMIT 1 FOR UPDATE
        `);
        const sameOrderRow = sameOrder.rows[0] as { order_id?: string; payload_hash?: string } | undefined;
        if (sameOrderRow?.order_id) {
          throw new TRPCError({ code: "CONFLICT", message: "COMMERCE_ORDER_ALREADY_STAGED" });
        }
        await tx.execute(sql`
          INSERT INTO retail_commerce_orders
            (order_id,tenant_id,connection_id,provider,contract_version,external_event_id,
             external_order_id,occurred_at,branch_ref,currency,gross_total,payload_hash,created_by)
          VALUES (${orderId},${ctx.tenantId},${input.connectionId},'SALLA','commerce.order.v1',
            ${input.externalEventId},${input.externalOrderId},${input.occurredAt}::timestamptz,
            ${input.branchRef},${input.currency},${grossTotal},${fingerprint},${ctx.user.id})
        `);
        for (const line of input.lines) {
          await tx.execute(sql`
            INSERT INTO retail_commerce_order_lines
              (tenant_id,order_id,sku,quantity,unit_price)
            VALUES (${ctx.tenantId},${orderId},${line.sku},${line.quantity},${line.unitPrice})
          `);
        }
        result.orderId = orderId;
        result.deduplicated = false;
      });

      return {
        orderId: result.orderId!,
        deduplicated: result.deduplicated!,
        state: "PENDING_REVIEW" as const,
        inventoryState: "PENDING_REVIEW" as const,
        accountingState: "PENDING_REVIEW" as const,
        paymentState: "NOT_REQUESTED" as const,
        providerSyncVerified: false as const,
        liveWebhookAccepted: false as const,
      };
    }),
});
