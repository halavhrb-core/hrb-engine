import { randomUUID } from "node:crypto";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const DB_URL = process.env.DATABASE_URL ?? "";
const describeDb = DB_URL ? describe : describe.skip;
const { Client } = pg;

describeDb("operations orchestrator persistence", () => {
  let client: pg.Client;

  beforeAll(async () => {
    client = new Client({ connectionString: DB_URL });
    await client.connect();
  });

  afterAll(async () => {
    await client?.end();
  });

  async function withTransaction(run: () => Promise<void>) {
    await client.query("BEGIN");
    try {
      await run();
    } finally {
      await client.query("ROLLBACK");
    }
  }
  async function expectConstraintFailure(
    sql: string,
    params: unknown[],
    code: string,
  ) {
    await client.query("SAVEPOINT expected_failure");
    try {
      await expect(client.query(sql, params)).rejects.toMatchObject({ code });
    } finally {
      await client.query("ROLLBACK TO SAVEPOINT expected_failure");
      await client.query("RELEASE SAVEPOINT expected_failure");
    }
  }

  it("rejects cross-tenant links for every transaction child table", async () => {
    await withTransaction(async () => {
      const transactionId = randomUUID();
      await client.query(
        "INSERT INTO operations_transactions(transaction_id, tenant_id, current_state) VALUES ($1, $2, 'REGISTERED')",
        [transactionId, "tenant-a"],
      );

      await expectConstraintFailure(
        "INSERT INTO operations_idempotency(tenant_id,idempotency_key,request_hash,transaction_id,status) VALUES ($1,$2,$3,$4,'PROCESSING')",
        ["tenant-b", "wrong-tenant", "a".repeat(64), transactionId],
        "23503",
      );
      await expectConstraintFailure(
        "INSERT INTO operations_audit_events(transaction_id,tenant_id,event_type,stage,status_code,payload_json) VALUES ($1,$2,'TEST','TEST','OPS_TEST','{}'::jsonb)",
        [transactionId, "tenant-b"],
        "23503",
      );

      await expectConstraintFailure(
        "INSERT INTO operations_outbox(tenant_id,transaction_id,event_type,payload_json) VALUES ($1,$2,'TEST','{}'::jsonb)",
        ["tenant-b", transactionId],
        "23503",
      );
    });
  });

  it("scopes idempotency keys by tenant", async () => {
    await withTransaction(async () => {
      const transactionA = randomUUID();
      const transactionB = randomUUID();
      await client.query(
        "INSERT INTO operations_transactions(transaction_id,tenant_id,current_state) VALUES ($1,'tenant-a','REGISTERED'),($2,'tenant-b','REGISTERED')",
        [transactionA, transactionB],
      );
      const key = "shared-client-key";
      await client.query(
        "INSERT INTO operations_idempotency(tenant_id,idempotency_key,request_hash,transaction_id,status) VALUES ('tenant-a',$1,$2,$3,'PROCESSING'),('tenant-b',$1,$4,$5,'PROCESSING')",
        [key, "a".repeat(64), transactionA, "b".repeat(64), transactionB],
      );
      const count = await client.query(
        "SELECT count(*)::int AS count FROM operations_idempotency WHERE idempotency_key=$1",
        [key],
      );
      expect(count.rows[0]?.count).toBe(2);
      await expectConstraintFailure(
        "INSERT INTO operations_idempotency(tenant_id,idempotency_key,request_hash,transaction_id,status) VALUES ('tenant-a',$1,$2,$3,'PROCESSING')",
        [key, "c".repeat(64), randomUUID()],
        "23505",
      );
    });
  });

  it("keeps audit events append-only", async () => {
    await withTransaction(async () => {
      const transactionId = randomUUID();
      await client.query(
        "INSERT INTO operations_transactions(transaction_id,tenant_id,current_state) VALUES ($1,'tenant-a','REGISTERED')",
        [transactionId],
      );
      const inserted = await client.query(
        "INSERT INTO operations_audit_events(transaction_id,tenant_id,event_type,stage,status_code,payload_json) VALUES ($1,'tenant-a','TEST','TEST','OPS_TEST','{}'::jsonb) RETURNING event_id",
        [transactionId],
      );
      await expectConstraintFailure(
        "UPDATE operations_audit_events SET status_code='MUTATED' WHERE event_id=$1",
        [inserted.rows[0].event_id],
        "P0001",
      );
    });
  });
});
