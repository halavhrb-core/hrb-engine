import { describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import { getDb } from "../db";
import {
  createOrResumePaymentSimulationAttempt,
  getPaymentSimulationReadback,
  issuePaymentSimulationReceipt,
  listRecentPaymentSimulationAttempts,
  recordPaymentSimulationResult,
} from "./retailPaymentSimulationStore";

const describeDb = process.env.DATABASE_URL ? describe.sequential : describe.skip;

describeDb("W06 cashier/payment simulation — live disposable PostgreSQL", () => {
  const suffix = `${Date.now()}-${Math.floor(Math.random() * 100000)}`;
  const tenantA = `w06-a-${suffix}`.slice(0, 63);
  const tenantB = `w06-b-${suffix}`.slice(0, 63);
  const terminalId = `terminal-${suffix}`;
  let approvedAttempt = "";
  let unknownAttempt = "";

  const database = async () => {
    const db = await getDb();
    if (!db) throw new Error("DATABASE_URL is set but PostgreSQL is unavailable");
    return db;
  };

  const start = (tenantId: string, orderId: string, attemptNo = 1) =>
    createOrResumePaymentSimulationAttempt({
      tenantId,
      orderId,
      terminalId,
      idempotencyKey: `${orderId}:attempt:${attemptNo}`,
      amountMinor: 1250,
      currency: "SAR",
    });

  it("creates an explicit simulation attempt and replays the exact request", async () => {
    const created = await start(tenantA, `order-approved-${suffix}`);
    approvedAttempt = created.attempt!.payment_attempt_id;
    expect(created).toMatchObject({ replayed: false, attempt: { state: "REQUESTED", terminal_id: terminalId } });

    const replay = await start(tenantA, `order-approved-${suffix}`);
    expect(replay.replayed).toBe(true);
    expect(replay.attempt!.payment_attempt_id).toBe(approvedAttempt);
  });

  it("rejects changed input under the same idempotency key", async () => {
    await expect(createOrResumePaymentSimulationAttempt({
      tenantId: tenantA,
      orderId: `order-approved-${suffix}`,
      terminalId,
      idempotencyKey: `order-approved-${suffix}:attempt:1`,
      amountMinor: 1251,
      currency: "SAR",
    })).rejects.toThrow("PAYMENT_SIMULATION_IDEMPOTENCY_CONFLICT");
  });

  it("keeps the same key independent across two tenants", async () => {
    const second = await start(tenantB, `order-approved-${suffix}`);
    expect(second.attempt!.payment_attempt_id).not.toBe(approvedAttempt);
    const db = await database();
    const counts = await db.execute(sql`
      SELECT tenant_id,count(*)::integer AS count
      FROM retail_payment_simulation_attempts
      WHERE idempotency_key=${`order-approved-${suffix}:attempt:1`}
      GROUP BY tenant_id ORDER BY tenant_id
    `);
    expect(counts.rows).toEqual([{ tenant_id: tenantA, count: 1 }, { tenant_id: tenantB, count: 1 }]);
  });

  it("serializes concurrent starts into one attempt and deterministic replays", async () => {
    const orderId = `order-concurrent-start-${suffix}`;
    const results = await Promise.all(Array.from({ length: 12 }, () => start(tenantA, orderId)));
    expect(new Set(results.map(result => result.attempt!.payment_attempt_id))).toHaveLength(1);
    expect(results.filter(result => !result.replayed)).toHaveLength(1);
    expect(results.filter(result => result.replayed)).toHaveLength(11);

    const db = await database();
    const counts = await db.execute(sql`
      SELECT count(*)::integer AS attempts,
             (SELECT count(*)::integer FROM retail_payment_simulation_events e
              WHERE e.tenant_id=${tenantA} AND e.payment_attempt_id=a.payment_attempt_id
                AND e.event_type='ATTEMPT_CREATED') AS created_events
      FROM retail_payment_simulation_attempts a
      WHERE tenant_id=${tenantA} AND order_id=${orderId}
      GROUP BY a.payment_attempt_id
    `);
    expect(counts.rows).toEqual([{ attempts: 1, created_events: 1 }]);
  });

  it("turns concurrent changed payloads into one accepted request and one explicit conflict", async () => {
    const orderId = `order-concurrent-conflict-${suffix}`;
    const idempotencyKey = `${orderId}:attempt:1`;
    const settled = await Promise.allSettled([1250, 1251].map(amountMinor =>
      createOrResumePaymentSimulationAttempt({ tenantId: tenantA, orderId, terminalId, idempotencyKey, amountMinor, currency: "SAR" })
    ));
    expect(settled.filter(result => result.status === "fulfilled")).toHaveLength(1);
    const rejected = settled.find(result => result.status === "rejected") as PromiseRejectedResult;
    expect(String(rejected.reason)).toContain("PAYMENT_SIMULATION_IDEMPOTENCY_CONFLICT");
  });

  it("records success, deduplicates the callback and issues one receipt", async () => {
    const result = await recordPaymentSimulationResult({
      tenantId: tenantA, paymentAttemptId: approvedAttempt, callbackKey: "callback-success-1", result: "SUCCESS",
    });
    expect(result).toMatchObject({ replayed: false, attempt: { state: "APPROVED" } });

    const duplicate = await recordPaymentSimulationResult({
      tenantId: tenantA, paymentAttemptId: approvedAttempt, callbackKey: "callback-success-1", result: "SUCCESS",
    });
    expect(duplicate.replayed).toBe(true);

    const receipt = await issuePaymentSimulationReceipt({ tenantId: tenantA, paymentAttemptId: approvedAttempt });
    const receiptReplay = await issuePaymentSimulationReceipt({ tenantId: tenantA, paymentAttemptId: approvedAttempt });
    expect(receipt.replayed).toBe(false);
    expect(receiptReplay).toMatchObject({ replayed: true, receipt: { receipt_id: receipt.receipt!.receipt_id } });
  });

  it("serializes concurrent callbacks and receipt requests without duplication", async () => {
    const created = await start(tenantA, `order-concurrent-completion-${suffix}`);
    const paymentAttemptId = created.attempt!.payment_attempt_id;
    const callbacks = await Promise.all(Array.from({ length: 8 }, () => recordPaymentSimulationResult({
      tenantId: tenantA,
      paymentAttemptId,
      callbackKey: "callback-concurrent-success",
      result: "SUCCESS",
    })));
    expect(callbacks.filter(result => !result.replayed)).toHaveLength(1);
    expect(callbacks.filter(result => result.replayed)).toHaveLength(7);

    const receipts = await Promise.all(Array.from({ length: 8 }, () =>
      issuePaymentSimulationReceipt({ tenantId: tenantA, paymentAttemptId })
    ));
    expect(new Set(receipts.map(result => result.receipt!.receipt_id))).toHaveLength(1);
    expect(receipts.filter(result => !result.replayed)).toHaveLength(1);
    expect(receipts.filter(result => result.replayed)).toHaveLength(7);

    const readback = await getPaymentSimulationReadback({ tenantId: tenantA, paymentAttemptId });
    expect(readback.events.map((event: any) => event.event_type)).toEqual([
      "ATTEMPT_CREATED", "RESULT_RECORDED", "RECEIPT_ISSUED",
    ]);
  });

  it("rejects a duplicate callback key carrying a different result", async () => {
    await expect(recordPaymentSimulationResult({
      tenantId: tenantA, paymentAttemptId: approvedAttempt, callbackKey: "callback-success-1", result: "DECLINED",
    })).rejects.toThrow("PAYMENT_SIMULATION_CALLBACK_CONFLICT");
  });

  it("does not issue receipts for decline or cancel", async () => {
    const declined = await start(tenantA, `order-declined-${suffix}`);
    await recordPaymentSimulationResult({ tenantId: tenantA, paymentAttemptId: declined.attempt!.payment_attempt_id, callbackKey: "decline-1", result: "DECLINED" });
    await expect(issuePaymentSimulationReceipt({ tenantId: tenantA, paymentAttemptId: declined.attempt!.payment_attempt_id })).rejects.toThrow("PAYMENT_SIMULATION_NOT_APPROVED");

    const cancelled = await start(tenantA, `order-cancelled-${suffix}`);
    await recordPaymentSimulationResult({ tenantId: tenantA, paymentAttemptId: cancelled.attempt!.payment_attempt_id, callbackKey: "cancel-1", result: "CANCELLED" });
    await expect(issuePaymentSimulationReceipt({ tenantId: tenantA, paymentAttemptId: cancelled.attempt!.payment_attempt_id })).rejects.toThrow("PAYMENT_SIMULATION_NOT_APPROVED");
  });

  it("keeps timeout unknown until a distinct late authoritative response", async () => {
    const created = await start(tenantA, `order-timeout-${suffix}`);
    unknownAttempt = created.attempt!.payment_attempt_id;
    const timeout = await recordPaymentSimulationResult({ tenantId: tenantA, paymentAttemptId: unknownAttempt, callbackKey: "timeout-1", result: "TIMEOUT" });
    expect(timeout.attempt!.state).toBe("UNKNOWN");
    await expect(issuePaymentSimulationReceipt({ tenantId: tenantA, paymentAttemptId: unknownAttempt })).rejects.toThrow("PAYMENT_SIMULATION_RESULT_UNKNOWN");

    const late = await recordPaymentSimulationResult({ tenantId: tenantA, paymentAttemptId: unknownAttempt, callbackKey: "late-provider-result-1", result: "SUCCESS" });
    expect(late.attempt!.state).toBe("APPROVED");
    await expect(issuePaymentSimulationReceipt({ tenantId: tenantA, paymentAttemptId: unknownAttempt })).resolves.toMatchObject({ replayed: false });
  });

  it("keeps disconnect unknown and never retries a financial request", async () => {
    const created = await start(tenantA, `order-disconnect-${suffix}`);
    const disconnected = await recordPaymentSimulationResult({ tenantId: tenantA, paymentAttemptId: created.attempt!.payment_attempt_id, callbackKey: "disconnect-1", result: "DISCONNECTED" });
    expect(disconnected.attempt!.state).toBe("UNKNOWN");
    await expect(recordPaymentSimulationResult({ tenantId: tenantA, paymentAttemptId: created.attempt!.payment_attempt_id, callbackKey: "disconnect-2", result: "DISCONNECTED" })).rejects.toThrow("PAYMENT_SIMULATION_TERMINAL_STATE_CONFLICT");
  });

  it("blocks reopening a completed order but permits exact request readback", async () => {
    await expect(start(tenantA, `order-approved-${suffix}`, 2)).rejects.toThrow("PAYMENT_SIMULATION_ORDER_ALREADY_COMPLETED");
    const replay = await start(tenantA, `order-approved-${suffix}`, 1);
    expect(replay).toMatchObject({ replayed: true, attempt: { payment_attempt_id: approvedAttempt } });
  });

  it("isolates foreign reads and preserves readback after a simulated restart", async () => {
    await expect(getPaymentSimulationReadback({ tenantId: tenantB, paymentAttemptId: approvedAttempt })).rejects.toThrow("PAYMENT_SIMULATION_ATTEMPT_NOT_FOUND");
    const restartedRead = await getPaymentSimulationReadback({ tenantId: tenantA, paymentAttemptId: unknownAttempt });
    expect(restartedRead).toMatchObject({ mode: "SIMULATION", collected: false, attempt: { state: "APPROVED" } });
    expect(restartedRead.receipt).toBeTruthy();
    expect(restartedRead.events).toHaveLength(4);
  });

  it("lists a bounded stable terminal page without leaking another tenant or terminal", async () => {
    const otherTerminal = `${terminalId}-other`;
    await createOrResumePaymentSimulationAttempt({
      tenantId: tenantA,
      orderId: `order-other-terminal-${suffix}`,
      terminalId: otherTerminal,
      idempotencyKey: `order-other-terminal-${suffix}:attempt:1`,
      amountMinor: 999,
      currency: "SAR",
    });
    const firstPage = await listRecentPaymentSimulationAttempts({ tenantId: tenantA, terminalId, limit: 2 });
    expect(firstPage).toMatchObject({ mode: "SIMULATION", collected: false, redacted: true });
    expect(firstPage.attempts).toHaveLength(2);
    expect(firstPage.nextCursor).toBeTruthy();
    expect(firstPage.attempts.every((attempt: any) => !attempt.tenant_id && !attempt.idempotency_key && !attempt.request_sha256)).toBe(true);

    const secondPage = await listRecentPaymentSimulationAttempts({
      tenantId: tenantA,
      terminalId,
      limit: 2,
      ...firstPage.nextCursor!,
    });
    expect(new Set([
      ...firstPage.attempts.map((attempt: any) => attempt.payment_attempt_id),
      ...secondPage.attempts.map((attempt: any) => attempt.payment_attempt_id),
    ]).size).toBe(firstPage.attempts.length + secondPage.attempts.length);

    const foreign = await listRecentPaymentSimulationAttempts({ tenantId: tenantB, terminalId, limit: 50 });
    expect(foreign.attempts.every((attempt: any) => attempt.payment_attempt_id !== approvedAttempt)).toBe(true);
    const other = await listRecentPaymentSimulationAttempts({ tenantId: tenantA, terminalId: otherTerminal, limit: 50 });
    expect(other.attempts).toHaveLength(1);
    expect(other.attempts[0].order_id).toBe(`order-other-terminal-${suffix}`);
  });

  it("summarizes each currency independently and preserves approved minor units as text", async () => {
    const summary = await listRecentPaymentSimulationAttempts({ tenantId: tenantA, terminalId, limit: 50 });
    const sar = summary.summary.find((row: any) => row.currency === "SAR");
    expect(sar).toBeTruthy();
    expect(typeof sar.approved_amount_minor).toBe("string");
    expect(BigInt(sar.approved_amount_minor)).toBeGreaterThan(0n);
    expect(Number(sar.attempt_count)).toBeGreaterThanOrEqual(Number(sar.approved_count));
  });

  it("keeps the callback/event ledger append-only", async () => {
    const db = await database();
    await expect(db.execute(sql`
      UPDATE retail_payment_simulation_events SET state_after='DECLINED'
      WHERE tenant_id=${tenantA} AND payment_attempt_id=${approvedAttempt}::uuid
    `)).rejects.toThrow();
    await expect(db.execute(sql`
      DELETE FROM retail_payment_simulation_events
      WHERE tenant_id=${tenantA} AND payment_attempt_id=${approvedAttempt}::uuid
    `)).rejects.toThrow();
  });
});
