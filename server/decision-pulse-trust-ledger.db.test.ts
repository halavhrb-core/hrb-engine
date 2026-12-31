import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { sql } from "drizzle-orm";
import type { User } from "../drizzle/schema";
import type { TrpcContext } from "./_core/context";
import { getDb } from "./db";
import { appRouter } from "./routers";

type Database = NonNullable<Awaited<ReturnType<typeof getDb>>>;
const describeDb = process.env.DATABASE_URL ? describe : describe.skip;

function user(id: number, tenantId: string, openId: string, role: "admin" | "user"): User {
  const now = new Date();
  return { id, openId, name: openId, email: `${openId}@example.invalid`, loginMethod: "integration-test", role, tenantId, status: "active", createdAt: now, updatedAt: now, lastSignedIn: now, oauthProvider: null, oauthProviderId: null };
}

function context(actor: User): TrpcContext {
  return { user: actor, req: { protocol: "https", headers: {} } as TrpcContext["req"], res: { clearCookie: () => undefined } as unknown as TrpcContext["res"] };
}

describeDb("DECISION_PULSE + TRUST_LEDGER — live PostgreSQL", () => {
  let db: Database | null = null;
  let owner: User | null = null;
  let nonOwner: User | null = null;
  let tenantId = "";
  const previousOwnerIds = process.env.PLATFORM_OWNER_USER_IDS;

  beforeAll(async () => {
    vi.stubEnv("HRB_RUNTIME_ZONE","sovereign");
    vi.stubEnv("GOOGLE_CLOUD_REGION","me-central2");
    db = await getDb();
    if (!db) throw new Error("test database unavailable");
    const suffix = `${Date.now()}${Math.floor(Math.random() * 10000)}`;
    tenantId = `pulse-${suffix}`.slice(0, 63);
    await db.execute(sql`INSERT INTO tenants (id, name, plan, is_active) VALUES (${tenantId}, 'Decision Pulse CI', 'starter', true)`);
    const ownerResult = await db.execute(sql`
      INSERT INTO users (openid, name, email, loginmethod, role, tenant_id, status)
      VALUES (${`pulse-owner-${suffix}`}, 'Decision Pulse Owner', ${`pulse-owner-${suffix}@example.invalid`}, 'integration-test', 'admin', ${tenantId}, 'active') RETURNING id
    `);
    const nonOwnerResult = await db.execute(sql`
      INSERT INTO users (openid, name, email, loginmethod, role, tenant_id, status)
      VALUES (${`pulse-user-${suffix}`}, 'Decision Pulse User', ${`pulse-user-${suffix}@example.invalid`}, 'integration-test', 'user', ${tenantId}, 'active') RETURNING id
    `);
    owner = user(Number((ownerResult.rows[0] as { id: number }).id), tenantId, `pulse-owner-${suffix}`, "admin");
    nonOwner = user(Number((nonOwnerResult.rows[0] as { id: number }).id), tenantId, `pulse-user-${suffix}`, "user");
    await db.execute(sql`INSERT INTO tenant_memberships (user_open_id,tenant_id,status) VALUES (${owner.openId},${tenantId},'active')`);
    process.env.PLATFORM_OWNER_USER_IDS = String(owner.id);
  });

  afterAll(async () => {
    vi.unstubAllEnvs();
    // trust_ledger_entries are intentionally append-only and the test database is disposable.
    if (db && owner && nonOwner) {
      await db.execute(sql`DELETE FROM owner_execution_requests WHERE tenant_id = ${tenantId}`);
      await db.execute(sql`DELETE FROM decision_pulse_proposals WHERE tenant_id = ${tenantId}`);
      await db.execute(sql`DELETE FROM decision_pulse_gate_runs WHERE tenant_id = ${tenantId}`);
      await db.execute(sql`DELETE FROM decision_pulse_cases WHERE tenant_id = ${tenantId}`);
      await db.execute(sql`DELETE FROM tenant_memberships WHERE tenant_id = ${tenantId}`);
      await db.execute(sql`DELETE FROM users WHERE id IN (${owner.id}, ${nonOwner.id})`);
      await db.execute(sql`DELETE FROM tenants WHERE id = ${tenantId}`);
    }
    if (previousOwnerIds === undefined) delete process.env.PLATFORM_OWNER_USER_IDS; else process.env.PLATFORM_OWNER_USER_IDS = previousOwnerIds;
  });

  it("denies every Decision Pulse procedure to a non-owner", async () => {
    await expect(appRouter.createCaller(context(nonOwner!)).decisionPulse.recent()).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("keeps control and showcase agents out of tenant decision writes", async () => {
    for (const agentId of ["platform-maintenance","market-research","showcase-hosting"]) {
      await expect(appRouter.createCaller(context(owner!)).decisionPulse.create({
        agentId, question:"اعرض حالة المصدر المعتمد فقط دون تغيير أي إعداد."
      })).rejects.toMatchObject({code:"FORBIDDEN"});
    }
  });

  it("creates six gates and two isolated non-executable proposals from verified HRB sources", async () => {
    const caller = appRouter.createCaller(context(owner!));
    const created = await caller.decisionPulse.create({
      agentId: "accounting",
      question: "اعرض معايير integration و accounting من المصادر المعتمدة فقط دون تغيير أي إعداد.",
    });
    expect(created.status).toBe("AWAITING_OWNER");
    expect(created.evidence.length).toBeGreaterThan(0);
    expect(created.proposals).toHaveLength(2);
    expect(created.proposals.every(proposal => proposal.requiredOwnerAction !== "APPROVE_EXECUTION")).toBe(true);
    expect(created.invariant).toContain("No external dispatch");

    const detail = await caller.decisionPulse.get({ decisionId: created.decisionId });
    expect(detail.gates).toHaveLength(6);
    expect(detail.gates.map((gate: any) => gate.gate_code)).toEqual([
      "D1_SCOPE_AUTHORIZATION", "D2_EVIDENCE_FRESHNESS", "D3_DOMAIN_SPECIALIZATION", "D4_RISK_POLICY", "D5_INDEPENDENT_PROPOSAL_A", "D6_INDEPENDENT_PROPOSAL_B",
    ]);
    expect(detail.proposals).toHaveLength(2);

    const gateRows = await db!.execute(sql`
      SELECT gate_code, sealed_assessment FROM decision_pulse_gate_runs
      WHERE decision_id = ${created.decisionId} AND tenant_id = ${tenantId}
      ORDER BY stage_no
    `);
    const proposalA = gateRows.rows?.[4] as { sealed_assessment: Record<string, unknown> };
    const proposalB = gateRows.rows?.[5] as { sealed_assessment: Record<string, unknown> };
    expect(Object.keys(proposalA.sealed_assessment).sort()).toEqual(["proposal_sha256", "slot"]);
    expect(Object.keys(proposalB.sealed_assessment).sort()).toEqual(["proposal_sha256", "slot"]);

    const approved = await caller.decisionPulse.decide({ decisionId: created.decisionId, action: "APPROVE_READ_ONLY", reason: "أوافق على فحص قراءة فقط محدود بالمصادر وبلا أي إرسال خارجي." });
    expect(approved.status).toBe("APPROVED");
    expect(approved.dispatch).toBe("NOT_PERFORMED");
    expect(approved.linkedExecutionRequestId).toMatch(/^[0-9a-f-]{36}$/i);
    expect(approved.nextRequiredAction).toBe("INDEPENDENT_EXECUTION_APPROVAL_REQUIRED");

    const linkedReceipt = await caller.ownerExecution.getReceipt({ requestId: approved.linkedExecutionRequestId! });
    expect(linkedReceipt.status).toBe("AWAITING_APPROVAL");
    expect(linkedReceipt.decision_id).toBe(created.decisionId);
    expect(linkedReceipt.independent_approval_at).toBeNull();

    // A second bridge approval may update the request state, but it cannot execute
    // while the server-side n8n channel is not configured.
    const afterIndependentApproval = await caller.ownerExecution.approveAndDispatch({ requestId: approved.linkedExecutionRequestId! });
    expect(afterIndependentApproval.status).toBe("BLOCKED");
    expect(afterIndependentApproval.error_code).toBe("N8N_EXECUTION_NOT_READY");
    expect(afterIndependentApproval.independent_approval_at).toBeTruthy();

    const ledger = await db!.execute(sql`
      SELECT sequence_no, entry_hash, previous_entry_hash FROM trust_ledger_entries
      WHERE tenant_id = ${tenantId} AND chain_id = (SELECT trust_chain_id FROM decision_pulse_cases WHERE decision_id = ${created.decisionId})
      ORDER BY sequence_no
    `);
    expect((ledger.rows ?? []).length).toBeGreaterThanOrEqual(8);
    const rows = ledger.rows as Array<{ sequence_no: number; entry_hash: string; previous_entry_hash: string | null }>;
    expect(rows[0].previous_entry_hash).toBeNull();
    expect(rows.slice(1).every((row, index) => row.previous_entry_hash === rows[index].entry_hash)).toBe(true);

    let appendOnlyError: unknown;
    try {
      await db!.execute(sql`
        UPDATE trust_ledger_entries SET event_type = 'TAMPERED'
        WHERE tenant_id = ${tenantId} AND chain_id = (SELECT trust_chain_id FROM decision_pulse_cases WHERE decision_id = ${created.decisionId})
      `);
    } catch (error) {
      appendOnlyError = error;
    }
    expect(appendOnlyError).toBeTruthy();
    const rootMessage = String((appendOnlyError as { cause?: { message?: string } })?.cause?.message ?? appendOnlyError);
    expect(rootMessage).toMatch(/HRB_TRUST_LEDGER_APPEND_ONLY/);
  });

  it("refuses sensitive content and does not create a decision", async () => {
    const caller = appRouter.createCaller(context(owner!));
    await expect(caller.decisionPulse.create({ question: "راجع رقم جوال العميل 0501234567 وقرر ما يجب فعله" })).rejects.toMatchObject({ code: "BAD_REQUEST" });
  });
});
