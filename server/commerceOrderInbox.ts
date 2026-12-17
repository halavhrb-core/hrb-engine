import { createHash, randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import {
  buildCommerceOrderReviewPlan,
  canonicalCommerceOrder,
  commerceOrderFingerprint,
  syntheticCommerceOrderSchema,
  type SyntheticCommerceOrder,
} from "@shared/commerce-order-contract";
import { getDb } from "./db";

export class CommerceOrderInboxError extends Error {
  constructor(
    readonly code:
      | "DATABASE_UNAVAILABLE"
      | "COMMERCE_ACTOR_NOT_AUTHORIZED_IN_TENANT"
      | "SALLA_CONNECTION_NOT_IDENTITY_VERIFIED"
      | "COMMERCE_EVENT_REUSED_WITH_DIFFERENT_PAYLOAD",
  ) {
    super(code);
    this.name = "CommerceOrderInboxError";
  }
}

function digestOrder(order: SyntheticCommerceOrder) {
  return createHash("sha256")
    .update(commerceOrderFingerprint(order), "utf8")
    .digest("hex");
}

export async function stageSyntheticCommerceOrder(
  tenantId: string,
  userId: number,
  input: SyntheticCommerceOrder,
) {
  const order = syntheticCommerceOrderSchema.parse(input);
  const review = buildCommerceOrderReviewPlan(order);
  const payloadSha256 = digestOrder(order);
  const db = await getDb();
  if (!db) throw new CommerceOrderInboxError("DATABASE_UNAVAILABLE");

  return db.transaction(async (tx: any) => {
    const identityKey = `${tenantId}:${order.connectionId}:${order.externalEventId}`;
    await tx.execute(
      sql`SELECT pg_advisory_xact_lock(hashtext(${identityKey}))`,
    );

    // The request admission check happens before this transaction. Re-check
    // and lock both current identities here so a concurrent suspension,
    // tenant move or membership-role downgrade cannot slip through the
    // exact-replay path, which does not execute the INSERT trigger below.
    const actor = await tx.execute(sql`
      SELECT 1
      FROM users AS actor
      JOIN tenant_memberships AS membership
        ON membership.user_open_id=actor.openid
       AND membership.tenant_id=${tenantId}
       AND membership.status='active'
       AND lower(btrim(membership.tenant_role)) IN (
         'admin','tenant_admin','owner','business_owner'
       )
      WHERE actor.id=${userId}
        AND actor.tenant_id=${tenantId}
        AND actor.role='admin'
        AND actor.status='active'
      FOR SHARE OF actor,membership
    `);
    if (!actor.rows[0]) {
      throw new CommerceOrderInboxError(
        "COMMERCE_ACTOR_NOT_AUTHORIZED_IN_TENANT",
      );
    }

    const connection = await tx.execute(sql`
      SELECT id
      FROM integration_registry
      WHERE tenant_id=${tenantId}
        AND id=${order.connectionId}
        AND integration_type='salla'
        AND status='AUTH_VERIFIED'
        AND last_check_result='AUTH_OK_NO_SYNC'
      FOR UPDATE
    `);
    if (!connection.rows[0]) {
      throw new CommerceOrderInboxError(
        "SALLA_CONNECTION_NOT_IDENTITY_VERIFIED",
      );
    }

    const existing = await tx.execute(sql`
      SELECT inbox_id,payload_sha256
      FROM commerce_order_inbox
      WHERE tenant_id=${tenantId}
        AND connection_id=${order.connectionId}
        AND external_event_id=${order.externalEventId}
      FOR UPDATE
    `);
    const prior = existing.rows[0] as
      | { inbox_id: string; payload_sha256: string }
      | undefined;
    if (prior) {
      if (prior.payload_sha256 !== payloadSha256) {
        throw new CommerceOrderInboxError(
          "COMMERCE_EVENT_REUSED_WITH_DIFFERENT_PAYLOAD",
        );
      }
      return {
        inboxId: prior.inbox_id,
        decision: "DEDUPLICATE" as const,
        ...review,
      };
    }

    const inboxId = randomUUID();
    await tx.execute(sql`
      INSERT INTO commerce_order_inbox(
        inbox_id,tenant_id,provider,connection_id,external_event_id,
        external_order_id,contract_version,occurred_at,currency,branch_ref,
        payload_sha256,normalized_order,state,inventory_state,
        accounting_state,payment_state,source_mode,created_by
      ) VALUES (
        ${inboxId},${tenantId},'SALLA',${order.connectionId},
        ${order.externalEventId},${order.externalOrderId},
        'commerce.order.v1',${order.occurredAt}::timestamptz,
        ${order.currency},${order.branchRef},${payloadSha256},
        ${JSON.stringify(canonicalCommerceOrder(order))}::jsonb,
        'PENDING_REVIEW','PENDING_REVIEW','PENDING_REVIEW',
        'NOT_REQUESTED','SYNTHETIC',${userId}
      )
    `);
    return {
      inboxId,
      decision: "INSERT" as const,
      ...review,
    };
  });
}

export async function listSyntheticCommerceOrders(
  tenantId: string,
  limit = 50,
) {
  const db = await getDb();
  if (!db) throw new CommerceOrderInboxError("DATABASE_UNAVAILABLE");
  const boundedLimit = Math.max(1, Math.min(100, Math.trunc(limit)));
  const result = await db.execute(sql`
    SELECT inbox_id,provider,connection_id,external_event_id,
           external_order_id,contract_version,occurred_at,currency,branch_ref,
           state,inventory_state,accounting_state,payment_state,source_mode,
           normalized_order,created_at
    FROM commerce_order_inbox
    WHERE tenant_id=${tenantId}
    ORDER BY created_at DESC,inbox_id DESC
    LIMIT ${boundedLimit}
  `);
  return result.rows;
}

