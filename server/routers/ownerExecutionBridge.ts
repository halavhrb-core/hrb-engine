import { finalReceipt, validSummary } from "../../autonomy/transport/receipt.mjs";
import { createHash, randomUUID } from "node:crypto";
import { z } from "zod";
import { sql } from "drizzle-orm";
import { TRPCError } from "@trpc/server";
import { platformOwnerProcedure, router } from "../_core/trpc";
import { assertExternalTextAllowed, detectSensitiveData } from "../_core/privacyGate";
import { recordAuditEvent } from "../auth/auditRecorder";
import { getDb } from "../db";
import { resolveTenantId } from "../_core/tenant";

export const PROVIDER_CAPABILITY_STATES = [
  "CONNECTED",
  "READ_ONLY",
  "EXECUTION_READY",
  "AUTH_REQUIRED",
  "UNAVAILABLE",
] as const;

type ProviderCapabilityState = typeof PROVIDER_CAPABILITY_STATES[number];
type OperationClass = "READ_ONLY" | "EXECUTION";
type RequestStatus = "QUEUED" | "AWAITING_APPROVAL" | "RUNNING" | "RETRYING" | "SUCCEEDED" | "FAILED" | "BLOCKED" | "CANCELLED";

type RequestRow = {
  request_id: string;
  tenant_id: string | null;
  decision_id: string | null;
  owner_user_id: number;
  operation_class: OperationClass;
  status: RequestStatus;
  task_text: string;
  task_sha256: string;
  provider: string | null;
  external_job_id: string | null;
  attempt_count: number;
  max_attempts: number;
  recovery_state: string;
  error_code: string | null;
  receipt: Record<string, unknown>;
  created_at: string;
  approved_at: string | null;
  linked_at: string | null;
  independent_approval_at: string | null;
  dispatched_at: string | null;
  completed_at: string | null;
  updated_at: string;
};

const taskInput = z.object({
  task: z.string().trim().min(3).max(2_000),
  operationClass: z.enum(["READ_ONLY", "EXECUTION"]),
});

const requestInput = z.object({ requestId: z.string().uuid() });

function configured(name: string): boolean {
  return Boolean(process.env[name]?.trim());
}

function capability(provider: string, status: ProviderCapabilityState, detail: string) {
  return { provider, status, detail, checked_at: new Date().toISOString() };
}

/**
 * Environment inspection only: no outbound request is made here, so the owner
 * console distinguishes a configured integration from an E2E-proven one.
 */
function providerCapabilities() {
  const ownerN8nUrl = process.env.HRB_OWNER_EXECUTION_N8N_URL?.trim();
  const ownerN8nToken = process.env.HRB_OWNER_EXECUTION_N8N_TOKEN?.trim();
  const ownerExecutionEnabled = process.env.HRB_OWNER_EXECUTION_ENABLED === "true";

  return [
    capability("n8n", ownerN8nUrl && ownerN8nToken && ownerExecutionEnabled ? "EXECUTION_READY" : ownerN8nUrl ? "READ_ONLY" : "AUTH_REQUIRED", ownerN8nUrl ? "Server-side endpoint configured; dispatch remains policy-gated." : "Owner execution endpoint is not configured."),
    capability("OpenAI", configured("OPENAI_API_KEY") ? "CONNECTED" : "UNAVAILABLE", configured("OPENAI_API_KEY") ? "Credential is present server-side; policy decides use." : "No runtime credential detected."),
    capability("Anthropic", configured("ANTHROPIC_API_KEY") ? "CONNECTED" : "UNAVAILABLE", configured("ANTHROPIC_API_KEY") ? "Credential is present server-side; policy decides use." : "No runtime credential detected."),
    capability("DeepSeek", configured("DEEPSEEK_API_KEY") ? "CONNECTED" : "UNAVAILABLE", configured("DEEPSEEK_API_KEY") ? "Credential is present server-side; policy decides use." : "No runtime credential detected."),
    capability("Gemini/Google", process.env.HRB_GEMINI_EXECUTION_ENABLED === "true" ? "EXECUTION_READY" : "AUTH_REQUIRED", "Requires an explicitly approved HRB Google/Gemini execution credential."),
    capability("Microsoft", process.env.HRB_MICROSOFT_EXECUTION_ENABLED === "true" ? "EXECUTION_READY" : "AUTH_REQUIRED", "Requires an explicitly approved HRB Microsoft Entra execution credential."),
    capability("GitHub", process.env.HRB_GITHUB_EXECUTION_ENABLED === "true" ? "EXECUTION_READY" : "AUTH_REQUIRED", "Requires an explicitly approved server-side GitHub execution credential."),
    capability("HRB705", process.env.HRB705_EXECUTION_ENABLED === "true" ? "EXECUTION_READY" : "AUTH_REQUIRED", "Requires an explicitly approved server-side HRB705 execution channel."),
  ];
}

async function requireDb() {
  const db = await getDb();
  if (!db) throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "قاعدة بيانات طلبات المالك غير متاحة" });
  return db;
}

function taskHash(task: string) {
  return createHash("sha256").update(task, "utf8").digest("hex");
}

function safeReceipt(row: RequestRow) {
  return {
    request_id: row.request_id,
    tenant_scope: row.tenant_id ? "SERVER_VERIFIED" : "LEGACY_UNSCOPED",
    decision_id: row.decision_id,
    linked_at: row.linked_at,
    independent_approval_at: row.independent_approval_at,
    status: row.status,
    operation_class: row.operation_class,
    executor: row.provider ?? "NOT_DISPATCHED",
    external_job_id: row.external_job_id,
    attempts: row.attempt_count,
    max_attempts: row.max_attempts,
    recovery_status: row.recovery_state,
    error_code: row.error_code,
    evidence: row.receipt ?? {},
    task_sha256: row.task_sha256,
    created_at: row.created_at,
    approved_at: row.approved_at,
    dispatched_at: row.dispatched_at,
    completed_at: row.completed_at,
    updated_at: row.updated_at,
    provider_status: providerCapabilities(),
  };
}

async function loadRequest(requestId: string, ownerUserId: number, tenantId: string): Promise<RequestRow> {
  const db = await requireDb();
  const result = await db.execute(sql`
    SELECT request_id, tenant_id, decision_id, owner_user_id, operation_class, status, task_text, task_sha256,
           provider, external_job_id, attempt_count, max_attempts, recovery_state,
           error_code, receipt, created_at, approved_at, linked_at, independent_approval_at, dispatched_at, completed_at, updated_at
    FROM owner_execution_requests
    WHERE request_id = ${requestId} AND owner_user_id = ${ownerUserId} AND tenant_id = ${tenantId}
    LIMIT 1
  `);
  const row = result.rows[0] as RequestRow | undefined;
  if (!row) throw new TRPCError({ code: "NOT_FOUND", message: "طلب التنفيذ غير موجود لهذا المالك" });
  return row;
}

async function dispatchRequest(row: RequestRow, ownerUserId: number): Promise<RequestRow> {
  const endpoint = process.env.HRB_OWNER_EXECUTION_N8N_URL?.trim();
  const token = process.env.HRB_OWNER_EXECUTION_N8N_TOKEN?.trim();
  const enabled = process.env.HRB_OWNER_EXECUTION_ENABLED === "true";
  const db = await requireDb();

  // Linked decisions require a separate execution-bridge confirmation; approval of
  // Decision Pulse alone can only create this request, never dispatch it.
  if ((row.decision_id || row.operation_class === "EXECUTION") && !row.independent_approval_at) {
    await db.execute(sql`
      UPDATE owner_execution_requests
      SET status = 'BLOCKED', error_code = 'INDEPENDENT_EXECUTION_APPROVAL_REQUIRED',
          recovery_state = 'OWNER_SECOND_APPROVAL_REQUIRED', updated_at = now(),
          receipt = ${JSON.stringify({ policy: "HRB_TWO_KEY_APPROVAL_V1", reason: "A linked decision requires an independent execution approval." })}::jsonb
      WHERE request_id = ${row.request_id} AND owner_user_id = ${ownerUserId}
    `);
    return loadRequest(row.request_id, ownerUserId, String(row.tenant_id));
  }

  const localTenant = process.env.HRB_LOCAL_TENANT?.trim();
  const localRoute = endpoint === "http://127.0.0.1:5678/webhook/hrb-autonomy";
  const wrongScope = (localRoute || localTenant) && (!localTenant || localTenant !== row.tenant_id);
  if (!endpoint || !token || !enabled || wrongScope) {
    await db.execute(sql`
      UPDATE owner_execution_requests
      SET status = 'BLOCKED', provider = 'n8n', error_code = 'N8N_EXECUTION_NOT_READY',
          recovery_state = 'AUTHORIZATION_REQUIRED', updated_at = now(),
          receipt = ${JSON.stringify({ provider_status: "AUTH_REQUIRED", reason: "Server-side n8n execution channel is not ready." })}::jsonb
      WHERE request_id = ${row.request_id} AND owner_user_id = ${ownerUserId}
    `);
    return loadRequest(row.request_id, ownerUserId, String(row.tenant_id));
  }

  // The privacy gate blocks PII and requires the global external-processing
  // switch. The bridge never passes a tenant id, an owner id, a credential, or
  // browser-supplied provider metadata to n8n.
  assertExternalTextAllowed(row.task_text, true);
  const claimed = await db.execute(sql`
    UPDATE owner_execution_requests
    SET status = 'RUNNING', provider = 'n8n', attempt_count = attempt_count + 1,
        dispatched_at = now(), updated_at = now(), recovery_state = 'DISPATCHED'
    WHERE request_id = ${row.request_id} AND owner_user_id = ${ownerUserId}
      AND tenant_id = ${row.tenant_id} AND status IN ('QUEUED', 'RETRYING')
      AND attempt_count = ${row.attempt_count} AND attempt_count < max_attempts
      AND ((operation_class = 'READ_ONLY' AND decision_id IS NULL) OR independent_approval_at IS NOT NULL)
    RETURNING request_id
  `);
  if (claimed.rows.length !== 1) return loadRequest(row.request_id, ownerUserId, String(row.tenant_id));

  try {
    const response = await fetch(endpoint, {
      redirect: "error",
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify({
        request_id: row.request_id,
        task: row.task_text,
        operation_class: row.operation_class,
        actor: "HRB_PLATFORM_OWNER",
        policy: "HRB_OWNER_EXECUTION_V1",
      }),
      signal: AbortSignal.timeout(90_000),
    });
    const raw = await response.text();
    const parsed: unknown = raw.length <= 2_000_000 ? JSON.parse(raw) : null;
    const payload: unknown = Array.isArray(parsed) && parsed.length === 1 ? parsed[0] : parsed;
    const succeeded = response.ok && finalReceipt(payload, row.request_id);
    const externalJobId = succeeded ? (payload as {execution_id: string}).execution_id : null;
    const result = succeeded ? payload : { reason: "MISSING_OR_MISMATCHED_FINAL_RECEIPT" };
    await db.execute(sql`
      UPDATE owner_execution_requests
      SET status = ${succeeded ? "SUCCEEDED" : "FAILED"}, external_job_id = ${externalJobId},
          completed_at = now(), updated_at = now(), recovery_state = ${succeeded ? "NONE" : "RECOVERY_ELIGIBLE"},
          error_code = ${succeeded ? null : response.ok ? "N8N_INVALID_RECEIPT" : `N8N_HTTP_${response.status}`},
          receipt = ${JSON.stringify({ provider: "n8n", http_status: response.status, result })}::jsonb
      WHERE request_id = ${row.request_id} AND owner_user_id = ${ownerUserId}
        AND tenant_id = ${row.tenant_id} AND status = 'RUNNING'
        AND attempt_count = ${row.attempt_count + 1}
    `);
  } catch (error) {
    const code = error instanceof SyntaxError ? "N8N_INVALID_RECEIPT" : error instanceof Error && error.name === "TimeoutError" ? "N8N_TIMEOUT" : "N8N_DISPATCH_FAILED";
    await db.execute(sql`
      UPDATE owner_execution_requests
      SET status = 'FAILED', completed_at = now(), updated_at = now(), recovery_state = 'RECOVERY_ELIGIBLE',
          error_code = ${code}, receipt = ${JSON.stringify({ provider: "n8n", error: code })}::jsonb
      WHERE request_id = ${row.request_id} AND owner_user_id = ${ownerUserId}
        AND tenant_id = ${row.tenant_id} AND status = 'RUNNING'
        AND attempt_count = ${row.attempt_count + 1}
    `);
  }
  return loadRequest(row.request_id, ownerUserId, String(row.tenant_id));
}

export const ownerExecutionBridgeRouter = router({
  // No text, no customer records, no selectable host. The host owns today's
  // approved payload, the durable queue, the day lock and all 841 receipts.
  runDailyBatch: platformOwnerProcedure.mutation(async ({ ctx }) => {
    const tenant = resolveTenantId(ctx.user as any);
    if (!tenant || tenant !== process.env.HRB_LOCAL_TENANT?.trim()) {
      throw new TRPCError({code:"FORBIDDEN", message:"TENANT_MISMATCH"});
    }
    const token = process.env.HRB_DAILY_N8N_TOKEN?.trim();
    if (!token || process.env.HRB_DAILY_N8N_ENABLED !== "true") {
      throw new TRPCError({code: "PRECONDITION_FAILED", message: "LOCAL_DAILY_NOT_READY"});
    }
    const day = new Intl.DateTimeFormat("sv-SE", {timeZone:"Asia/Riyadh"}).format(new Date());
    const response = await fetch("http://127.0.0.1:5678/webhook/hrb-autonomy-daily", {
      method: "POST", redirect: "error", signal: AbortSignal.timeout(95_000),
      headers: {Authorization: `Bearer ${token}`, "Content-Type":"application/json"},
      body: "{}",
    });
    const report: unknown = response.ok ? await response.json() : null;
    if (!validSummary(report, day)) throw new TRPCError({code:"PRECONDITION_FAILED", message:"DAILY_RECEIPT_REJECTED"});
    const {build,count,operations} = report;
    await recordAuditEvent({
      action: "owner_daily_batch_verified", entityType: "owner_execution_request",
      entityId: day, userId: ctx.user.id, metadata: {build,count,operations},
    });
    return { day, build, count, operations };
  }),

  capabilities: platformOwnerProcedure.query(() => ({
    policy: "HRB_OWNER_EXECUTION_V1",
    capabilities: providerCapabilities(),
  })),

  submit: platformOwnerProcedure.input(taskInput).mutation(async ({ ctx, input }) => {
    const tenantId = resolveTenantId(ctx.user as any);
    const sensitive = detectSensitiveData(input.task);
    if (sensitive.length) {
      throw new TRPCError({ code: "BAD_REQUEST", message: `أزل البيانات الشخصية أو الحساسة قبل حفظ الطلب: ${sensitive.join("، ")}` });
    }
    const db = await requireDb();
    const requestId = randomUUID();
    const initialStatus: RequestStatus = input.operationClass === "EXECUTION" ? "AWAITING_APPROVAL" : "QUEUED";
    await db.execute(sql`
      INSERT INTO owner_execution_requests
        (request_id, tenant_id, owner_user_id, operation_class, status, task_text, task_sha256, receipt)
      VALUES
        (${requestId}, ${tenantId}, ${Number(ctx.user.id)}, ${input.operationClass}, ${initialStatus}, ${input.task}, ${taskHash(input.task)},
         ${JSON.stringify({ policy: "HRB_OWNER_EXECUTION_V1", source: "owner_workspace", tenant_scope: "SERVER_VERIFIED", data_classification: "INTERNAL_SANITIZED" })}::jsonb)
    `);
    await recordAuditEvent({
      action: "owner_execution_requested",
      entityType: "owner_execution_request",
      entityId: requestId,
      userId: ctx.user.id,
      metadata: { operationClass: input.operationClass, task_sha256: taskHash(input.task), status: initialStatus },
    });
    return safeReceipt(await loadRequest(requestId, Number(ctx.user.id), tenantId));
  }),

  dispatchReadOnly: platformOwnerProcedure.input(requestInput).mutation(async ({ ctx, input }) => {
    const tenantId = resolveTenantId(ctx.user as any);
    const row = await loadRequest(input.requestId, Number(ctx.user.id), tenantId);
    if (row.operation_class !== "READ_ONLY") throw new TRPCError({ code: "PRECONDITION_FAILED", message: "يتطلب الطلب التنفيذي بوابة الموافقة قبل الإرسال" });
    if (row.status !== "QUEUED" && row.status !== "RETRYING") throw new TRPCError({ code: "PRECONDITION_FAILED", message: "حالة الطلب لا تسمح بالإرسال" });
    const receipt = safeReceipt(await dispatchRequest(row, Number(ctx.user.id)));
    await recordAuditEvent({ action: "owner_execution_dispatched", entityType: "owner_execution_request", entityId: row.request_id, userId: ctx.user.id, metadata: { operationClass: row.operation_class, status: receipt.status } });
    return receipt;
  }),

  approveAndDispatch: platformOwnerProcedure.input(requestInput).mutation(async ({ ctx, input }) => {
    const tenantId = resolveTenantId(ctx.user as any);
    const row = await loadRequest(input.requestId, Number(ctx.user.id), tenantId);
    const requiresIndependentApproval = row.operation_class === "EXECUTION" || (row.operation_class === "READ_ONLY" && Boolean(row.decision_id));
    if (!requiresIndependentApproval || row.status !== "AWAITING_APPROVAL") {
      throw new TRPCError({ code: "PRECONDITION_FAILED", message: "لا يوجد طلب مرتبط أو تنفيذي بانتظار موافقة مستقلة من المالك" });
    }
    const db = await requireDb();
    await db.execute(sql`
      UPDATE owner_execution_requests
      SET status = 'QUEUED', approved_at = now(), independent_approval_at = now(), updated_at = now(), recovery_state = 'OWNER_SECOND_APPROVAL_GRANTED'
      WHERE request_id = ${row.request_id} AND owner_user_id = ${Number(ctx.user.id)} AND tenant_id = ${tenantId}
        AND status = 'AWAITING_APPROVAL'
    `);
    const queued = await loadRequest(row.request_id, Number(ctx.user.id), tenantId);
    const receipt = safeReceipt(await dispatchRequest(queued, Number(ctx.user.id)));
    await recordAuditEvent({ action: "owner_execution_approved_and_dispatched", entityType: "owner_execution_request", entityId: row.request_id, userId: ctx.user.id, metadata: { status: receipt.status } });
    return receipt;
  }),

  retry: platformOwnerProcedure.input(requestInput).mutation(async ({ ctx, input }) => {
    const tenantId = resolveTenantId(ctx.user as any);
    const row = await loadRequest(input.requestId, Number(ctx.user.id), tenantId);
    if (!['FAILED', 'BLOCKED'].includes(row.status) || row.attempt_count >= row.max_attempts) {
      throw new TRPCError({ code: "PRECONDITION_FAILED", message: "لا يسمح مسار الاسترداد بإعادة محاولة هذا الطلب" });
    }
    const db = await requireDb();
    await db.execute(sql`
      UPDATE owner_execution_requests
      SET status = 'RETRYING', updated_at = now(), recovery_state = 'RETRY_REQUESTED'
      WHERE request_id = ${row.request_id} AND owner_user_id = ${Number(ctx.user.id)}
        AND tenant_id = ${tenantId} AND status IN ('FAILED', 'BLOCKED')
        AND attempt_count = ${row.attempt_count} AND attempt_count < max_attempts
    `);
    const retried = await loadRequest(row.request_id, Number(ctx.user.id), tenantId);
    return safeReceipt(await dispatchRequest(retried, Number(ctx.user.id)));
  }),

  getReceipt: platformOwnerProcedure.input(requestInput).query(async ({ ctx, input }) =>
    safeReceipt(await loadRequest(input.requestId, Number(ctx.user.id), resolveTenantId(ctx.user as any))),
  ),

  recent: platformOwnerProcedure.query(async ({ ctx }) => {
    const db = await requireDb();
    const result = await db.execute(sql`
      SELECT request_id, tenant_id, decision_id, owner_user_id, operation_class, status, task_text, task_sha256,
             provider, external_job_id, attempt_count, max_attempts, recovery_state,
             error_code, receipt, created_at, approved_at, linked_at, independent_approval_at, dispatched_at, completed_at, updated_at
      FROM owner_execution_requests
      WHERE owner_user_id = ${Number(ctx.user.id)} AND tenant_id = ${resolveTenantId(ctx.user as any)}
      ORDER BY created_at DESC
      LIMIT 30
    `);
    return { receipts: (result.rows as RequestRow[]).map(safeReceipt) };
  }),
});
