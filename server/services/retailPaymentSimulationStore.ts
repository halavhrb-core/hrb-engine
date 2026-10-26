import { createHash, randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { getDb } from "../db";
import { buildExecutionTruth } from "../../shared/execution-truth";
import {
  assertPaymentSimulationIdentity,
  assertPaymentSimulationReceiptAllowed,
  assertPaymentSimulationTransition,
  classifyPaymentSimulationReplay,
  normalizePaymentSimulationListWindow,
  type PaymentSimulationIdentity,
  type PaymentSimulationResult,
  type PaymentSimulationState,
} from "../../shared/retail-payment-simulation";

type AttemptRow = {
  payment_attempt_id: string;
  tenant_id: string;
  order_id: string;
  terminal_id: string;
  idempotency_key: string;
  request_sha256: string;
  amount_minor: number | string;
  currency: string;
  state: PaymentSimulationState;
  last_result: PaymentSimulationResult | null;
  resolved_at: string | Date | null;
  created_at: string | Date;
  updated_at: string | Date;
};

type ReceiptRow = {
  receipt_id: string;
  payment_attempt_id: string;
  order_id: string;
  receipt_number: string;
  amount_minor: number | string;
  currency: string;
  issued_at: string | Date;
};

type ListRow = Pick<AttemptRow,
  "payment_attempt_id" | "order_id" | "amount_minor" | "currency" | "state" |
  "last_result" | "resolved_at" | "created_at" | "updated_at"
>;

type SummaryRow = {
  currency: string;
  attempt_count: string;
  requested_count: string;
  approved_count: string;
  declined_count: string;
  cancelled_count: string;
  unknown_count: string;
  approved_amount_minor: string;
};

function first<T>(result: { rows?: unknown[] }): T | null {
  return (result.rows?.[0] as T | undefined) ?? null;
}

async function requireDb() {
  const db = await getDb();
  if (!db) throw new Error("PAYMENT_SIMULATION_DATABASE_UNAVAILABLE");
  return db;
}

function requestHash(input: PaymentSimulationIdentity): string {
  return createHash("sha256").update(JSON.stringify([
    input.tenantId, input.orderId, input.terminalId,
    input.idempotencyKey, input.amountMinor, input.currency,
  ])).digest("hex");
}

function comparable(row: AttemptRow): PaymentSimulationIdentity & { requestSha256: string } {
  return {
    tenantId: row.tenant_id,
    orderId: row.order_id,
    terminalId: row.terminal_id,
    idempotencyKey: row.idempotency_key,
    amountMinor: Number(row.amount_minor),
    currency: row.currency,
    requestSha256: row.request_sha256,
  };
}

export async function createOrResumePaymentSimulationAttempt(input: PaymentSimulationIdentity) {
  assertPaymentSimulationIdentity(input);
  const requestSha256 = requestHash(input);
  const db = await requireDb();
  return db.transaction(async tx => {
    // Serialize same-key starts across pooled connections before lookup. A
    // database UNIQUE violation is not an acceptable replay receipt.
    await tx.execute(sql`
      SELECT pg_advisory_xact_lock(hashtextextended(
        ${`retail-payment-simulation:attempt:${input.tenantId}:${input.idempotencyKey}`}, 0
      ))
    `);
    const found = first<AttemptRow>(await tx.execute(sql`
      SELECT payment_attempt_id,tenant_id,order_id,terminal_id,idempotency_key,
             request_sha256,amount_minor,currency,state,last_result,resolved_at,created_at,updated_at
      FROM retail_payment_simulation_attempts
      WHERE tenant_id=${input.tenantId} AND idempotency_key=${input.idempotencyKey}
      FOR UPDATE
    `));
    if (found) {
      classifyPaymentSimulationReplay(comparable(found), { ...input, requestSha256 });
      return { attempt: found, replayed: true };
    }

    await tx.execute(sql`
      SELECT pg_advisory_xact_lock(hashtextextended(
        ${`retail-payment-simulation:order:${input.tenantId}:${input.orderId}`}, 0
      ))
    `);
    const completed = first(await tx.execute(sql`
      SELECT receipt_id FROM retail_payment_simulation_receipts
      WHERE tenant_id=${input.tenantId} AND order_id=${input.orderId} LIMIT 1
    `));
    if (completed) throw new Error("PAYMENT_SIMULATION_ORDER_ALREADY_COMPLETED");

    const paymentAttemptId = randomUUID();
    const created = first<AttemptRow>(await tx.execute(sql`
      INSERT INTO retail_payment_simulation_attempts (
        payment_attempt_id,tenant_id,order_id,terminal_id,idempotency_key,
        request_sha256,amount_minor,currency
      ) VALUES (
        ${paymentAttemptId},${input.tenantId},${input.orderId},${input.terminalId},
        ${input.idempotencyKey},${requestSha256},${input.amountMinor},${input.currency}
      ) RETURNING payment_attempt_id,tenant_id,order_id,terminal_id,idempotency_key,
                  request_sha256,amount_minor,currency,state,last_result,resolved_at,created_at,updated_at
    `));
    await tx.execute(sql`
      INSERT INTO retail_payment_simulation_events (
        event_id,tenant_id,payment_attempt_id,callback_key,event_type,state_after
      ) VALUES (${randomUUID()},${input.tenantId},${paymentAttemptId},'attempt:create','ATTEMPT_CREATED','REQUESTED')
    `);
    return { attempt: created, replayed: false };
  });
}

export async function recordPaymentSimulationResult(input: {
  tenantId: string;
  paymentAttemptId: string;
  callbackKey: string;
  result: PaymentSimulationResult;
}) {
  if (!/^[A-Za-z0-9][A-Za-z0-9_.:@/-]{2,127}$/.test(input.callbackKey)) {
    throw new Error("PAYMENT_SIMULATION_CALLBACK_KEY_INVALID");
  }
  const db = await requireDb();
  return db.transaction(async tx => {
    const attempt = first<AttemptRow>(await tx.execute(sql`
      SELECT payment_attempt_id,tenant_id,order_id,terminal_id,idempotency_key,
             request_sha256,amount_minor,currency,state,last_result,resolved_at,created_at,updated_at
      FROM retail_payment_simulation_attempts
      WHERE tenant_id=${input.tenantId} AND payment_attempt_id=${input.paymentAttemptId}::uuid
      FOR UPDATE
    `));
    if (!attempt) throw new Error("PAYMENT_SIMULATION_ATTEMPT_NOT_FOUND");

    const callback = first<{ result_code: PaymentSimulationResult | null; state_after: PaymentSimulationState }>(await tx.execute(sql`
      SELECT result_code,state_after FROM retail_payment_simulation_events
      WHERE tenant_id=${input.tenantId} AND payment_attempt_id=${input.paymentAttemptId}::uuid
        AND callback_key=${input.callbackKey} LIMIT 1
    `));
    if (callback) {
      if (callback.result_code !== input.result) throw new Error("PAYMENT_SIMULATION_CALLBACK_CONFLICT");
      return { attempt: { ...attempt, state: callback.state_after }, replayed: true };
    }

    const next = assertPaymentSimulationTransition(attempt.state, input.result);
    const changed = first<AttemptRow>(await tx.execute(sql`
      UPDATE retail_payment_simulation_attempts
      SET state=${next},last_result=${input.result},
          resolved_at=CASE WHEN ${next} IN ('APPROVED','DECLINED','CANCELLED') THEN now() ELSE NULL END,
          updated_at=now()
      WHERE tenant_id=${input.tenantId} AND payment_attempt_id=${input.paymentAttemptId}::uuid
      RETURNING payment_attempt_id,tenant_id,order_id,terminal_id,idempotency_key,
                request_sha256,amount_minor,currency,state,last_result,resolved_at,created_at,updated_at
    `));
    await tx.execute(sql`
      INSERT INTO retail_payment_simulation_events (
        event_id,tenant_id,payment_attempt_id,callback_key,event_type,result_code,state_after
      ) VALUES (
        ${randomUUID()},${input.tenantId},${input.paymentAttemptId}::uuid,${input.callbackKey},
        'RESULT_RECORDED',${input.result},${next}
      )
    `);
    return { attempt: changed, replayed: false };
  });
}

export async function issuePaymentSimulationReceipt(input: { tenantId: string; paymentAttemptId: string }) {
  const db = await requireDb();
  return db.transaction(async tx => {
    const attempt = first<AttemptRow>(await tx.execute(sql`
      SELECT payment_attempt_id,tenant_id,order_id,terminal_id,idempotency_key,
             request_sha256,amount_minor,currency,state,last_result,resolved_at,created_at,updated_at
      FROM retail_payment_simulation_attempts
      WHERE tenant_id=${input.tenantId} AND payment_attempt_id=${input.paymentAttemptId}::uuid
      FOR UPDATE
    `));
    if (!attempt) throw new Error("PAYMENT_SIMULATION_ATTEMPT_NOT_FOUND");
    assertPaymentSimulationReceiptAllowed(attempt.state);

    const replay = first<ReceiptRow>(await tx.execute(sql`
      SELECT receipt_id,payment_attempt_id,order_id,receipt_number,amount_minor,currency,issued_at
      FROM retail_payment_simulation_receipts
      WHERE tenant_id=${input.tenantId} AND payment_attempt_id=${input.paymentAttemptId}::uuid LIMIT 1
    `));
    if (replay) return { receipt: replay, replayed: true };

    await tx.execute(sql`
      SELECT pg_advisory_xact_lock(hashtextextended(
        ${`retail-payment-simulation:order:${input.tenantId}:${attempt.order_id}`}, 0
      ))
    `);
    const completedOrder = first(await tx.execute(sql`
      SELECT receipt_id FROM retail_payment_simulation_receipts
      WHERE tenant_id=${input.tenantId} AND order_id=${attempt.order_id} LIMIT 1
    `));
    if (completedOrder) throw new Error("PAYMENT_SIMULATION_ORDER_ALREADY_COMPLETED");

    const receiptId = randomUUID();
    const receiptNumber = `SIM-${new Date().toISOString().slice(0, 10).replaceAll("-", "")}-${randomUUID().slice(0, 8).toUpperCase()}`;
    const receipt = first<ReceiptRow>(await tx.execute(sql`
      INSERT INTO retail_payment_simulation_receipts (
        receipt_id,tenant_id,payment_attempt_id,order_id,receipt_number,amount_minor,currency
      ) VALUES (
        ${receiptId},${input.tenantId},${input.paymentAttemptId}::uuid,${attempt.order_id},
        ${receiptNumber},${attempt.amount_minor},${attempt.currency}
      ) RETURNING receipt_id,payment_attempt_id,order_id,receipt_number,amount_minor,currency,issued_at
    `));
    await tx.execute(sql`
      INSERT INTO retail_payment_simulation_events (
        event_id,tenant_id,payment_attempt_id,callback_key,event_type,result_code,state_after
      ) VALUES (
        ${randomUUID()},${input.tenantId},${input.paymentAttemptId}::uuid,'receipt:issue',
        'RECEIPT_ISSUED','SUCCESS','APPROVED'
      )
    `);
    return { receipt, replayed: false };
  });
}

export async function getPaymentSimulationReadback(input: { tenantId: string; paymentAttemptId: string }) {
  const db = await requireDb();
  const attempt = first<AttemptRow>(await db.execute(sql`
    SELECT payment_attempt_id,tenant_id,order_id,terminal_id,idempotency_key,
           request_sha256,amount_minor,currency,state,last_result,resolved_at,created_at,updated_at
    FROM retail_payment_simulation_attempts
    WHERE tenant_id=${input.tenantId} AND payment_attempt_id=${input.paymentAttemptId}::uuid LIMIT 1
  `));
  if (!attempt) throw new Error("PAYMENT_SIMULATION_ATTEMPT_NOT_FOUND");
  const receipt = first<ReceiptRow>(await db.execute(sql`
    SELECT receipt_id,payment_attempt_id,order_id,receipt_number,amount_minor,currency,issued_at
    FROM retail_payment_simulation_receipts
    WHERE tenant_id=${input.tenantId} AND payment_attempt_id=${input.paymentAttemptId}::uuid LIMIT 1
  `));
  const events = (await db.execute(sql`
    SELECT event_id,callback_key,event_type,result_code,state_after,created_at
    FROM retail_payment_simulation_events
    WHERE tenant_id=${input.tenantId} AND payment_attempt_id=${input.paymentAttemptId}::uuid
    ORDER BY created_at,event_id
  `)).rows;
  const receiptRef = receipt?.receipt_id ?? (events.at(-1) as { event_id?: string } | undefined)?.event_id ?? null;
  return {
    attempt, receipt, events, mode: "SIMULATION" as const, collected: false as const,
    truth: buildExecutionTruth({
      commandRef: "retailPaymentSimulation.readback",
      attempted: true,
      receiptRef,
      simulation: true,
    }),
  };
}

export async function listRecentPaymentSimulationAttempts(input: {
  tenantId: string;
  terminalId: string;
  limit: number;
  beforeCreatedAt?: string;
  beforePaymentAttemptId?: string;
}) {
  const window = normalizePaymentSimulationListWindow(input);
  const db = await requireDb();
  const pageSize = window.limit + 1;
  const selected = window.beforeCreatedAt
    ? await db.execute(sql`
        SELECT payment_attempt_id,order_id,amount_minor,currency,state,last_result,
               resolved_at,created_at,updated_at
        FROM retail_payment_simulation_attempts
        WHERE tenant_id=${input.tenantId} AND terminal_id=${input.terminalId}
          AND (created_at,payment_attempt_id) <
              (${window.beforeCreatedAt}::timestamptz,${window.beforePaymentAttemptId}::uuid)
        ORDER BY created_at DESC,payment_attempt_id DESC
        LIMIT ${pageSize}
      `)
    : await db.execute(sql`
        SELECT payment_attempt_id,order_id,amount_minor,currency,state,last_result,
               resolved_at,created_at,updated_at
        FROM retail_payment_simulation_attempts
        WHERE tenant_id=${input.tenantId} AND terminal_id=${input.terminalId}
        ORDER BY created_at DESC,payment_attempt_id DESC
        LIMIT ${pageSize}
      `);
  const page = (selected.rows as ListRow[]).slice(0, window.limit);
  const tail = page.at(-1);
  const nextCursor = selected.rows.length > window.limit && tail
    ? {
        beforeCreatedAt: new Date(tail.created_at).toISOString(),
        beforePaymentAttemptId: tail.payment_attempt_id,
      }
    : null;

  const summary = (await db.execute(sql`
    SELECT currency,
           count(*)::text AS attempt_count,
           count(*) FILTER (WHERE state='REQUESTED')::text AS requested_count,
           count(*) FILTER (WHERE state='APPROVED')::text AS approved_count,
           count(*) FILTER (WHERE state='DECLINED')::text AS declined_count,
           count(*) FILTER (WHERE state='CANCELLED')::text AS cancelled_count,
           count(*) FILTER (WHERE state='UNKNOWN')::text AS unknown_count,
           coalesce(sum(amount_minor) FILTER (WHERE state='APPROVED'),0)::text AS approved_amount_minor
    FROM retail_payment_simulation_attempts
    WHERE tenant_id=${input.tenantId} AND terminal_id=${input.terminalId}
    GROUP BY currency ORDER BY currency
  `)).rows as SummaryRow[];

  return {
    attempts: page,
    nextCursor,
    summary,
    mode: "SIMULATION" as const,
    collected: false as const,
    redacted: true as const,
    truth: buildExecutionTruth({
      commandRef: "retailPaymentSimulation.listRecent",
      attempted: page.length > 0,
      simulation: true,
    }),
  };
}
