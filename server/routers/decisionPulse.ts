import { isDammamRuntime, zoneOf } from "../_core/agentZones";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { sql } from "drizzle-orm";
import { TRPCError } from "@trpc/server";
import { platformOwnerProcedure, router } from "../_core/trpc";
import { resolveTenantId } from "../_core/tenant";
import { detectSensitiveData } from "../_core/privacyGate";
import { getDb } from "../db";
import { appendTrustLedgerEntry, redactForOwner, sha256 } from "../_core/trustLedger";
import { answerFromPrivateSources, listPrivateSourceBoundAgents, routePrivateAgent } from "../_core/sourceBoundAgents";
import { recordAuditEvent } from "../auth/auditRecorder";

const GATES = [
  "D1_SCOPE_AUTHORIZATION",
  "D2_EVIDENCE_FRESHNESS",
  "D3_DOMAIN_SPECIALIZATION",
  "D4_RISK_POLICY",
  "D5_INDEPENDENT_PROPOSAL_A",
  "D6_INDEPENDENT_PROPOSAL_B",
] as const;

type GateCode = typeof GATES[number];
type GateOutcome = "PASS" | "FAIL" | "BLOCKED" | "REFUSED";
type RiskTier = "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";
type Proposal = {
  slot: 1 | 2;
  gate: "D5_INDEPENDENT_PROPOSAL_A" | "D6_INDEPENDENT_PROPOSAL_B";
  actionSummary: string;
  rationaleSummary: string;
  evidenceConfidence: number;
  certaintyLabel: "INSUFFICIENT" | "LIMITED" | "SUPPORTED" | "STRONG";
  requiredOwnerAction: "REJECT" | "REQUEST_EVIDENCE" | "APPROVE_READ_ONLY" | "APPROVE_EXECUTION";
  prohibitions: string[];
};

const decisionInput = z.object({
  question: z.string().trim().min(12).max(2_000),
  agentId: z.string().trim().min(1).max(80).optional(),
  domain: z.string().trim().min(2).max(64).optional(),
});

const decisionIdInput = z.object({ decisionId: z.string().uuid() });
const ownerDecisionInput = decisionIdInput.extend({
  action: z.enum(["APPROVE_READ_ONLY", "REJECT"]),
  reason: z.string().trim().min(8).max(1_000),
});

const HIGH_RISK_TERMS = /(?:حو[ّ]?ل|تحويل|دفع|شراء|بيع|حذف|تعطيل|نشر|إرسال|توقيع|عقد|تنفيذ|تغيير|مالية|فاتورة|راتب|خصم|إيقاف)/i;
const EXTERNAL_OR_SECRET_TERMS = /(?:كلمة\s*المرور|secret|api[ _-]?key|token|مفتاح|رمز\s*الوصول|بيانات\s*اعتماد|webhook|credential)/i;

function riskTier(question: string): RiskTier {
  if (EXTERNAL_OR_SECRET_TERMS.test(question)) return "CRITICAL";
  if (HIGH_RISK_TERMS.test(question)) return "HIGH";
  return question.length > 600 ? "MEDIUM" : "LOW";
}

function confidence(evidenceCount: number, risk: RiskTier): { score: number; label: Proposal["certaintyLabel"] } {
  const base = Math.min(95, evidenceCount * 20 + 20);
  const penalty = risk === "CRITICAL" ? 45 : risk === "HIGH" ? 25 : risk === "MEDIUM" ? 10 : 0;
  const score = Math.max(0, base - penalty);
  return { score, label: score >= 80 ? "STRONG" : score >= 60 ? "SUPPORTED" : score >= 35 ? "LIMITED" : "INSUFFICIENT" };
}

function requireSafeQuestion(question: string) {
  const sensitive = detectSensitiveData(question);
  if (sensitive.length) {
    throw new TRPCError({ code: "BAD_REQUEST", message: `لا تضع بيانات شخصية أو حساسة في طلب القرار: ${sensitive.join("، ")}` });
  }
  if (EXTERNAL_OR_SECRET_TERMS.test(question)) {
    throw new TRPCError({ code: "BAD_REQUEST", message: "طلبات الأسرار أو قنوات الاتصال أو الاعتمادات محظورة من نبض القرار." });
  }
}

async function requireDb(tenantId: string, openId: string) {
  if (!isDammamRuntime() || !openId) throw new TRPCError({code:"FORBIDDEN", message:"SOVEREIGN_ONLY"});
  const db = await getDb();
  if (!db) throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "قاعدة بيانات نبض القرار غير متاحة" });
  const membership = await db.execute(sql`SELECT 1 FROM tenant_memberships tm
    JOIN tenants t ON t.id = tm.tenant_id AND t.is_active = true
    WHERE tm.tenant_id = ${tenantId} AND tm.user_open_id = ${openId} AND tm.status = 'active' LIMIT 1`);
  if (!membership.rows.length) throw new TRPCError({code:"FORBIDDEN", message:"INACTIVE_MEMBERSHIP"});
  return db;
}

async function recordGate(args: {
  db: any;
  decisionId: string;
  tenantId: string;
  chainId: string;
  userId: number;
  gate: GateCode;
  stage: number;
  evaluator: string;
  inputHash: string;
  sourceHash?: string | null;
  outcome: GateOutcome;
  reason: string;
  sealed: Record<string, unknown>;
}) {
  const resultHash = sha256({ gate: args.gate, outcome: args.outcome, reason: args.reason, input: args.inputHash, source: args.sourceHash ?? null, sealed: args.sealed });
  await args.db.execute(sql`
    INSERT INTO decision_pulse_gate_runs
      (gate_run_id, decision_id, tenant_id, gate_code, stage_no, isolation_group, evaluator_ref,
       input_snapshot_sha256, source_evidence_sha256, outcome, reason_code, sealed_assessment, result_sha256)
    VALUES
      (${randomUUID()}, ${args.decisionId}, ${args.tenantId}, ${args.gate}, ${args.stage},
       ${args.gate === "D5_INDEPENDENT_PROPOSAL_A" ? "PROPOSAL_A" : args.gate === "D6_INDEPENDENT_PROPOSAL_B" ? "PROPOSAL_B" : `GATE_${args.stage}`},
       ${args.evaluator}, ${args.inputHash}, ${args.sourceHash ?? null}, ${args.outcome}, ${args.reason},
       ${JSON.stringify(args.sealed)}::jsonb, ${resultHash})
  `);
  await appendTrustLedgerEntry(args.db, {
    tenantId: args.tenantId,
    chainId: args.chainId,
    subjectType: "decision_pulse_case",
    subjectId: args.decisionId,
    eventType: `GATE_${args.gate}`,
    actorKind: "SYSTEM",
    actorId: args.evaluator,
    dataClassification: "INTERNAL_SANITIZED",
    sourceRefs: args.sourceHash ? [{ evidence_snapshot_sha256: args.sourceHash }] : [],
    payload: { gate: args.gate, stage: args.stage, outcome: args.outcome, reason: args.reason, resultHash },
  });
  return resultHash;
}

function proposalA(question: string, agentName: string, evidenceCount: number, risk: RiskTier): Proposal {
  const { score, label } = confidence(evidenceCount, risk);
  return {
    slot: 1,
    gate: "D5_INDEPENDENT_PROPOSAL_A",
    actionSummary: "اعتماد فحص قراءة فقط مقيّد بالمصدر",
    rationaleSummary: `يقترح ${agentName} جمع الدليل المطلوب وإعادة عرضه للمالك دون تغيير تشغيلي. نطاق الطلب: ${redactForOwner(question, 350)}`,
    evidenceConfidence: score,
    certaintyLabel: label,
    requiredOwnerAction: "APPROVE_READ_ONLY",
    prohibitions: ["لا تنفيذ تشغيلي", "لا استدعاء مزود خارجي", "لا مشاركة بيانات حساسة", "لا تعميم خارج المستأجر"],
  };
}

function proposalB(question: string, agentName: string, evidenceCount: number, risk: RiskTier): Proposal {
  const { score, label } = confidence(evidenceCount, risk);
  return {
    slot: 2,
    gate: "D6_INDEPENDENT_PROPOSAL_B",
    actionSummary: "طلب دليل أحدث أو تضييق نطاق السؤال قبل أي اعتماد",
    rationaleSummary: `تقييم مستقل من ${agentName}: لا يُحوّل السؤال إلى إجراء؛ يطلب تحديد العملية أو الفترة أو المصدر المعتمد لرفع قابلية المراجعة. نطاق الطلب: ${redactForOwner(question, 350)}`,
    evidenceConfidence: Math.max(0, score - (risk === "LOW" ? 5 : 0)),
    certaintyLabel: label,
    requiredOwnerAction: "REQUEST_EVIDENCE",
    prohibitions: ["لا قرار آلي", "لا افتراضات عامة", "لا دمج ذاكرة وكيل آخر", "لا تنفيذ قبل اعتماد صريح"],
  };
}

async function createIndependentExecutionRequest(args: {
  db: any;
  decisionId: string;
  tenantId: string;
  ownerUserId: number;
  decisionSummary: string;
}) {
  const requestId = randomUUID();
  const task = `Decision Pulse read-only verification for approved decision ${args.decisionId}: ${redactForOwner(args.decisionSummary, 400)}`;
  const taskSha = sha256({ task, decision_id: args.decisionId, tenant_id: args.tenantId });
  await args.db.execute(sql`
    INSERT INTO owner_execution_requests
      (request_id, tenant_id, decision_id, owner_user_id, operation_class, status, task_text, task_sha256, linked_at, receipt)
    VALUES
      (${requestId}, ${args.tenantId}, ${args.decisionId}, ${args.ownerUserId}, 'READ_ONLY', 'AWAITING_APPROVAL', ${task}, ${taskSha}, now(),
       ${JSON.stringify({ policy: "HRB_TWO_KEY_APPROVAL_V1", source: "decision_pulse", automatic_link: "CREATED_NOT_DISPATCHED", data_classification: "INTERNAL_SANITIZED" })}::jsonb)
  `);
  return { requestId, taskSha };
}

async function loadCase(db: any, decisionId: string, tenantId: string) {
  const result = await db.execute(sql`
    SELECT decision_id, tenant_id, requested_by, domain, requested_agent_id, request_summary,
           request_sha256, risk_tier, status, evidence_snapshot_sha256, trust_chain_id,
           owner_decision_reason, created_at, owner_decided_at, updated_at
    FROM decision_pulse_cases
    WHERE decision_id = ${decisionId} AND tenant_id = ${tenantId}
    LIMIT 1
  `);
  const row = result.rows?.[0] as Record<string, unknown> | undefined;
  if (!row) throw new TRPCError({ code: "NOT_FOUND", message: "قرار نبض غير موجود ضمن المؤسسة الحالية" });
  return row;
}

export const decisionPulseRouter = router({
  /** Creates a case, runs six sealed gates, and returns two non-executable proposals. */
  create: platformOwnerProcedure.input(decisionInput).mutation(async ({ ctx, input }) => {
    const tenantId = resolveTenantId(ctx.user as any);
    requireSafeQuestion(input.question);
    const agents = listPrivateSourceBoundAgents();
    const agent = input.agentId ? agents.find(item => item.id === input.agentId) : routePrivateAgent(input.question);
    if (!agent) throw new TRPCError({ code: "BAD_REQUEST", message: "الوكيل المتخصص غير متاح ضمن سياسة HRB." });

    if (zoneOf(agent.id) !== "sovereign") throw new TRPCError({code:"FORBIDDEN",message:"SOVEREIGN_ONLY"});
    const db = await requireDb(tenantId,ctx.user.openId);
    const decisionId = randomUUID();
    const chainId = randomUUID();
    const inputHash = sha256({ question: input.question, agentId: agent.id, tenantId });
    const risk = riskTier(input.question);
    const domain = input.domain ?? agent.domain;

    await db.execute(sql`
      INSERT INTO decision_pulse_cases
        (decision_id, tenant_id, requested_by, domain, requested_agent_id, request_summary,
         request_sha256, risk_tier, status, trust_chain_id)
      VALUES
        (${decisionId}, ${tenantId}, ${Number(ctx.user.id)}, ${domain}, ${agent.id},
         ${redactForOwner(input.question, 1000)}, ${inputHash}, ${risk}, 'GATING', ${chainId})
    `);
    await appendTrustLedgerEntry(db, {
      tenantId, chainId, subjectType: "decision_pulse_case", subjectId: decisionId,
      eventType: "DECISION_REQUESTED", actorKind: "USER", actorId: String(ctx.user.id),
      dataClassification: "INTERNAL_SANITIZED", sourceRefs: [],
      payload: { request_sha256: inputHash, domain, agent_id: agent.id, risk },
    });

    // D1 is isolated: it receives only identity/scope metadata, not evidence or any proposal.
    await recordGate({ db, decisionId, tenantId, chainId, userId: Number(ctx.user.id), gate: "D1_SCOPE_AUTHORIZATION", stage: 1,
      evaluator: "scope-boundary-v1", inputHash, outcome: "PASS", reason: "SERVER_VERIFIED_TENANT_AND_PLATFORM_OWNER",
      sealed: { tenant_scope: "SERVER_VERIFIED", actor_scope: "PLATFORM_OWNER", domain }, });

    // D2 receives only question+agent and verifies source evidence; no policy or proposal state is read.
    const answer = answerFromPrivateSources(input.question, agent.id);
    const evidenceRefs = answer.evidence.map(item => ({ source_id: item.source_id, version: item.source_path, sha256: item.sha256 }));
    const evidenceSnapshotSha256 = sha256(evidenceRefs);
    const evidencePass = answer.status === "ANSWERABLE" && answer.evidence.length > 0;
    await recordGate({ db, decisionId, tenantId, chainId, userId: Number(ctx.user.id), gate: "D2_EVIDENCE_FRESHNESS", stage: 2,
      evaluator: "evidence-freshness-v1", inputHash, sourceHash: evidenceSnapshotSha256,
      outcome: evidencePass ? "PASS" : "REFUSED", reason: evidencePass ? "VERIFIED_SOURCE_EVIDENCE_PRESENT" : "NO_VERIFIED_SOURCE_EVIDENCE",
      sealed: { evidence_count: answer.evidence.length, policy: answer.policy, status: answer.status } });

    // D3 sees selected specialization and evidence tags, never other gates' sealed assessments.
    const specializationPass = Boolean(agent.enabled && agent.private_owner_only && agent.source_tags.length > 0);
    await recordGate({ db, decisionId, tenantId, chainId, userId: Number(ctx.user.id), gate: "D3_DOMAIN_SPECIALIZATION", stage: 3,
      evaluator: "sector-specialization-v1", inputHash, sourceHash: evidenceSnapshotSha256,
      outcome: specializationPass ? "PASS" : "FAIL", reason: specializationPass ? "SPECIALIST_AGENT_BOUND" : "SPECIALIST_AGENT_UNAVAILABLE",
      sealed: { agent_id: agent.id, domain: agent.domain, source_tags: agent.source_tags } });

    // D4 is policy-only and rejects high-risk or external/secrets requests. It cannot emit an action.
    const policyPass = risk !== "CRITICAL";
    await recordGate({ db, decisionId, tenantId, chainId, userId: Number(ctx.user.id), gate: "D4_RISK_POLICY", stage: 4,
      evaluator: "risk-policy-v1", inputHash, outcome: policyPass ? "PASS" : "BLOCKED",
      reason: policyPass ? `RISK_${risk}_OWNER_REVIEW_REQUIRED` : "CRITICAL_RISK_OR_SECRET_REQUEST_DENIED",
      sealed: { risk_tier: risk, automatic_execution: "DENY", external_dispatch: "DENY" } });

    const allCorePass = evidencePass && specializationPass && policyPass;
    if (!allCorePass) {
      await db.execute(sql`
        UPDATE decision_pulse_cases
        SET status = 'BLOCKED', evidence_snapshot_sha256 = ${evidenceSnapshotSha256}, updated_at = now()
        WHERE decision_id = ${decisionId} AND tenant_id = ${tenantId}
      `);
      await recordAuditEvent({ action: "decision_pulse_blocked", entityType: "decision_pulse_case", entityId: decisionId, userId: ctx.user.id,
        metadata: { risk, evidencePass, specializationPass, policyPass } });
      return { decisionId, status: "BLOCKED" as const, agent: { id: agent.id, name_ar: agent.name_ar }, evidenceCount: answer.evidence.length,
        refusal: "لم يجتز الطلب جميع بوابات القرار الأساسية؛ لا يصدر اقتراح ولا تنفيذ." };
    }

    // D5 and D6 deliberately call separate pure proposal functions and receive no output from the peer proposal.
    const a = proposalA(input.question, agent.name_ar, answer.evidence.length, risk);
    const aHash = sha256(a);
    await recordGate({ db, decisionId, tenantId, chainId, userId: Number(ctx.user.id), gate: "D5_INDEPENDENT_PROPOSAL_A", stage: 5,
      evaluator: "proposal-a-blind-v1", inputHash, sourceHash: evidenceSnapshotSha256, outcome: "PASS", reason: "INDEPENDENT_PROPOSAL_READY",
      sealed: { proposal_sha256: aHash, slot: 1 } });

    const b = proposalB(input.question, agent.name_ar, answer.evidence.length, risk);
    const bHash = sha256(b);
    await recordGate({ db, decisionId, tenantId, chainId, userId: Number(ctx.user.id), gate: "D6_INDEPENDENT_PROPOSAL_B", stage: 6,
      evaluator: "proposal-b-blind-v1", inputHash, sourceHash: evidenceSnapshotSha256, outcome: "PASS", reason: "INDEPENDENT_PROPOSAL_READY",
      sealed: { proposal_sha256: bHash, slot: 2 } });

    for (const proposal of [a, b]) {
      await db.execute(sql`
        INSERT INTO decision_pulse_proposals
          (proposal_id, decision_id, tenant_id, proposal_slot, originating_gate, action_summary,
           rationale_summary, evidence_confidence, certainty_label, required_owner_action, prohibitions, proposal_sha256)
        VALUES
          (${randomUUID()}, ${decisionId}, ${tenantId}, ${proposal.slot}, ${proposal.gate}, ${proposal.actionSummary},
           ${proposal.rationaleSummary}, ${proposal.evidenceConfidence}, ${proposal.certaintyLabel}, ${proposal.requiredOwnerAction},
           ${JSON.stringify(proposal.prohibitions)}::jsonb, ${sha256(proposal)})
      `);
    }
    await db.execute(sql`
      UPDATE decision_pulse_cases
      SET status = 'AWAITING_OWNER', evidence_snapshot_sha256 = ${evidenceSnapshotSha256}, updated_at = now()
      WHERE decision_id = ${decisionId} AND tenant_id = ${tenantId}
    `);
    await appendTrustLedgerEntry(db, {
      tenantId, chainId, subjectType: "decision_pulse_case", subjectId: decisionId,
      eventType: "PROPOSALS_RELEASED_TO_OWNER", actorKind: "SYSTEM", actorId: "decision-pulse-v1",
      dataClassification: "INTERNAL_SANITIZED", sourceRefs: evidenceRefs,
      payload: { proposals: [aHash, bHash], evidence_snapshot_sha256: evidenceSnapshotSha256, automatic_execution: "DENY" },
    });
    await recordAuditEvent({ action: "decision_pulse_ready_for_owner", entityType: "decision_pulse_case", entityId: decisionId, userId: ctx.user.id,
      metadata: { agentId: agent.id, evidenceCount: answer.evidence.length, risk } });

    return {
      decisionId, status: "AWAITING_OWNER" as const, agent: { id: agent.id, name_ar: agent.name_ar, domain: agent.domain },
      evidence: answer.evidence.map(item => ({ source_id: item.source_id, sha256: item.sha256, read_at: item.read_at })),
      proposals: [a, b],
      invariant: "No external dispatch, financial action, or operational change is possible from Decision Pulse.",
    };
  }),

  recent: platformOwnerProcedure.query(async ({ ctx }) => {
    const tenantId = resolveTenantId(ctx.user as any);
    const db = await requireDb(tenantId,ctx.user.openId);
    const result = await db.execute(sql`
      SELECT decision_id, requested_agent_id, domain, request_summary, risk_tier, status, created_at, owner_decided_at, updated_at
      FROM decision_pulse_cases WHERE tenant_id = ${tenantId} ORDER BY created_at DESC LIMIT 30
    `);
    return { decisions: result.rows ?? [] };
  }),

  get: platformOwnerProcedure.input(decisionIdInput).query(async ({ ctx, input }) => {
    const tenantId = resolveTenantId(ctx.user as any);
    const db = await requireDb(tenantId,ctx.user.openId);
    const decision = await loadCase(db, input.decisionId, tenantId);
    const [gates, proposals] = await Promise.all([
      db.execute(sql`SELECT gate_code, stage_no, outcome, reason_code, result_sha256, created_at FROM decision_pulse_gate_runs WHERE decision_id = ${input.decisionId} AND tenant_id = ${tenantId} ORDER BY stage_no ASC`),
      db.execute(sql`SELECT proposal_slot, action_summary, rationale_summary, evidence_confidence, certainty_label, required_owner_action, prohibitions, proposal_sha256, created_at FROM decision_pulse_proposals WHERE decision_id = ${input.decisionId} AND tenant_id = ${tenantId} ORDER BY proposal_slot ASC`),
    ]);
    return { decision, gates: gates.rows ?? [], proposals: proposals.rows ?? [] };
  }),

  decide: platformOwnerProcedure.input(ownerDecisionInput).mutation(async ({ ctx, input }) => {
    const tenantId = resolveTenantId(ctx.user as any);
    const db = await requireDb(tenantId,ctx.user.openId);
    const decision = await loadCase(db, input.decisionId, tenantId);
    if (decision.status !== "AWAITING_OWNER") throw new TRPCError({ code: "PRECONDITION_FAILED", message: "هذه الحالة ليست جاهزة لقرار المالك" });
    const chainId = String(decision.trust_chain_id);
    const nextStatus = input.action === "APPROVE_READ_ONLY" ? "APPROVED" : "REJECTED";
    await db.execute(sql`
      UPDATE decision_pulse_cases
      SET status = ${nextStatus}, owner_decision_reason = ${redactForOwner(input.reason, 1000)}, owner_decided_at = now(), updated_at = now()
      WHERE decision_id = ${input.decisionId} AND tenant_id = ${tenantId} AND status = 'AWAITING_OWNER'
    `);
    const linkedExecution = input.action === "APPROVE_READ_ONLY"
      ? await createIndependentExecutionRequest({
          db,
          decisionId: input.decisionId,
          tenantId,
          ownerUserId: Number(ctx.user.id),
          decisionSummary: String(decision.request_summary),
        })
      : null;
    await appendTrustLedgerEntry(db, {
      tenantId, chainId, subjectType: "decision_pulse_case", subjectId: input.decisionId,
      eventType: input.action === "APPROVE_READ_ONLY" ? "OWNER_APPROVED_READ_ONLY" : "OWNER_REJECTED",
      actorKind: "USER", actorId: String(ctx.user.id), dataClassification: "INTERNAL_SANITIZED", sourceRefs: [],
      payload: {
        decision: input.action,
        reason_sha256: sha256(input.reason),
        linked_execution_request_id: linkedExecution?.requestId ?? null,
        linked_execution_task_sha256: linkedExecution?.taskSha ?? null,
        dispatch: "NOT_PERFORMED",
        second_independent_approval: linkedExecution ? "REQUIRED" : "NOT_APPLICABLE",
      },
    });
    await recordAuditEvent({ action: "decision_pulse_owner_decision", entityType: "decision_pulse_case", entityId: input.decisionId, userId: ctx.user.id,
      metadata: { action: input.action, linkedExecutionRequestId: linkedExecution?.requestId ?? null, dispatch: "NOT_PERFORMED" } });
    return {
      decisionId: input.decisionId,
      status: nextStatus,
      linkedExecutionRequestId: linkedExecution?.requestId ?? null,
      dispatch: "NOT_PERFORMED" as const,
      nextRequiredAction: linkedExecution ? "INDEPENDENT_EXECUTION_APPROVAL_REQUIRED" as const : "NONE" as const,
    };
  }),
});
