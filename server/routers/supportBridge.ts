import { createHash, randomUUID } from "node:crypto";
import { validDay, validCalendar, supportTiming, deviceHeartbeat } from "../services/contractServiceHelpers.mjs";
import { TRPCError } from "@trpc/server";
import { sql, type SQL } from "drizzle-orm";
import { z } from "zod";
import {
  SUPPORT_ACTION_POLICY,
  SUPPORT_ACTIONS,
  SUPPORT_CAPABILITIES,
  SUPPORT_SESSION_MODES,
  actionAllowedBySession,
  uniqueCapabilities,
  type SupportAction,
  type SupportCapability,
} from "../../shared/support-bridge";
import { recordAuditEvent, sanitizeAuditValue } from "../auth/auditRecorder";
import { isPlatformOwnerIdentity } from "../auth/platformOwner";
import { isPlatformSupportIdentity } from "../auth/platformSupport";
import { getDb } from "../db";
import { platformSupportProcedure, publicProcedure, router, tenantProcedure } from "../_core/trpc";
import { resolveTenantId } from "../_core/tenant";

type UserIdentity = { id: number; role: string; tenantId?: string | null };
type CaseRow = { case_id: string; tenant_id: string; assigned_support_user_id: number | null; status: string };
type SessionRow = {
  session_id: string;
  tenant_id: string;
  case_id: string;
  device_id: string;
  requested_by_support_user_id: number;
  mode: string;
  requested_capabilities: string[];
  approved_capabilities: string[];
  status: string;
  consent_expires_at: string | null;
};

const capabilitySchema = z.enum(SUPPORT_CAPABILITIES);
const actionSchema = z.enum(SUPPORT_ACTIONS);
const modeSchema = z.enum(SUPPORT_SESSION_MODES);
const signalTypeSchema = z.enum(["VIEWER_READY", "OFFER", "ANSWER", "ICE", "SCREEN_STARTED", "SCREEN_STOPPED"]);
const idSchema = z.string().uuid();
const actionParametersSchema = z.object({
  integrationId: z.string().trim().min(2).max(80).optional(),
  reason: z.string().trim().min(2).max(500).optional(),
}).strict();

function fail(code: "BAD_REQUEST" | "FORBIDDEN" | "NOT_FOUND" | "PRECONDITION_FAILED" | "SERVICE_UNAVAILABLE", message: string): never {
  throw new TRPCError({ code, message });
}

async function database() {
  const db = await getDb();
  if (!db) fail("SERVICE_UNAVAILABLE", "خدمة الدعم غير متاحة لأن قاعدة البيانات غير متصلة");
  return db;
}

async function rows<T>(statement: SQL): Promise<T[]> {
  const db = await database();
  const result = await db.execute(statement);
  return result.rows as T[];
}

function installationHash(tenantId: string, installationId: string) {
  return createHash("sha256").update(`${tenantId}:${installationId}`, "utf8").digest("hex");
}

function safeObject(value: unknown): Record<string, unknown> {
  const sanitized = sanitizeAuditValue(value);
  if (!sanitized || typeof sanitized !== "object" || Array.isArray(sanitized)) return {};
  const serialized = JSON.stringify(sanitized);
  if (serialized.length > 32_000) fail("BAD_REQUEST", "بيانات التشخيص أكبر من الحد المسموح");
  return sanitized as Record<string, unknown>;
}

function supportIdentity(user: UserIdentity): boolean {
  return isPlatformSupportIdentity({ id: Number(user.id), role: user.role });
}

async function loadCase(caseId: string): Promise<CaseRow> {
  const found = await rows<CaseRow>(sql`
    SELECT case_id, tenant_id, assigned_support_user_id, status
    FROM support_cases WHERE case_id = ${caseId} LIMIT 1
  `);
  if (!found[0]) fail("NOT_FOUND", "طلب الدعم غير موجود");
  return found[0];
}

async function loadSession(sessionId: string): Promise<SessionRow> {
  const found = await rows<SessionRow>(sql`
    SELECT session_id, tenant_id, case_id, device_id, requested_by_support_user_id,
           mode, requested_capabilities, approved_capabilities, status, consent_expires_at
    FROM support_sessions WHERE session_id = ${sessionId} LIMIT 1
  `);
  if (!found[0]) fail("NOT_FOUND", "جلسة الدعم غير موجودة");
  return found[0];
}

function assertTenant(user: UserIdentity, tenantId: string): void {
  if (resolveTenantId(user as never) !== tenantId) fail("FORBIDDEN", "هذه البيانات تخص مؤسسة أخرى");
}

async function assertCustomerCaseActor(user: UserIdentity, caseId: string, tenantId: string): Promise<void> {
  assertTenant(user, tenantId);
  if (user.role === "admin") return;
  const owned = await rows<{ requested_by: number }>(sql`
    SELECT requested_by FROM support_cases
    WHERE case_id = ${caseId} AND tenant_id = ${tenantId} LIMIT 1
  `);
  if (Number(owned[0]?.requested_by) !== Number(user.id)) fail("FORBIDDEN", "طلب الدعم يخص مستخدمًا آخر داخل المؤسسة");
}

async function assertSessionActor(user: UserIdentity, session: SessionRow): Promise<"CUSTOMER" | "SUPPORT"> {
  if (supportIdentity(user)) {
    const owner = isPlatformOwnerIdentity({ id: Number(user.id), role: user.role });
    if (!owner && session.requested_by_support_user_id !== Number(user.id)) {
      fail("FORBIDDEN", "الجلسة مسندة إلى عضو دعم آخر");
    }
    return "SUPPORT";
  }
  await assertCustomerCaseActor(user, session.case_id, session.tenant_id);
  return "CUSTOMER";
}

function activeSession(session: SessionRow): void {
  if (session.status !== "ACTIVE") fail("PRECONDITION_FAILED", "جلسة الدعم غير نشطة");
  if (!session.consent_expires_at || new Date(session.consent_expires_at).getTime() <= Date.now()) {
    fail("PRECONDITION_FAILED", "موافقة المشترك انتهت ويجب طلب موافقة جديدة");
  }
}

function audit(action: string, tenantId: string, userId: number, entityType: string, entityId: string, metadata?: Record<string, unknown>) {
  return recordAuditEvent({ action, tenantId, userId, entityType, entityId, metadata });
}

function parseIceServers(): RTCIceServer[] {
  const raw = process.env.HRB_SUPPORT_ICE_SERVERS_JSON?.trim();
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.slice(0, 5).flatMap((item): RTCIceServer[] => {
      if (!item || typeof item !== "object") return [];
      const candidate = item as Record<string, unknown>;
      const urls = candidate.urls;
      if (!(typeof urls === "string" || (Array.isArray(urls) && urls.every(value => typeof value === "string")))) return [];
      return [{
        urls,
        username: typeof candidate.username === "string" ? candidate.username : undefined,
        credential: typeof candidate.credential === "string" ? candidate.credential : undefined,
      }];
    });
  } catch {
    return [];
  }
}

export const supportBridgeRouter = router({
  policy: publicProcedure.query(({ ctx }) => {
    const user = ctx.user as UserIdentity;
    return ({
    actor: supportIdentity(user) ? "SUPPORT" as const : "CUSTOMER" as const,
    isPlatformOwner: isPlatformOwnerIdentity({ id: Number(user.id), role: user.role }),
    capabilities: SUPPORT_CAPABILITIES,
    actions: SUPPORT_ACTION_POLICY,
    consentVersion: "HRB_SUPPORT_CONSENT_V1",
    screenMediaStored: false,
    arbitraryShellAllowed: false,
  }); }),

  registerDevice: tenantProcedure.input(z.object({
    installationId: z.string().uuid(),
    displayName: z.string().trim().min(2).max(120),
    deviceClass: z.enum(["BROWSER", "DESKTOP_AGENT", "MOBILE_AGENT", "MANAGED_DEVICE"]),
    platform: z.string().trim().max(80).optional(),
    browser: z.string().trim().max(80).optional(),
    agentVersion: z.string().trim().max(32).optional(),
    capabilities: z.array(capabilitySchema).max(SUPPORT_CAPABILITIES.length),
    context: z.object({
      currentRoute: z.string().max(240).optional(),
      locale: z.string().max(24).optional(),
      timezone: z.string().max(80).optional(),
      viewport: z.string().max(40).optional(),
      online: z.boolean().optional(),
      serviceWorker: z.boolean().optional(),
      screenShare: z.boolean().optional(),
      userAgentFamily: z.string().max(80).optional(),
    }).strict(),
  })).mutation(async ({ ctx, input }) => {
    const db = await database();
    const hash = installationHash(ctx.tenantId, input.installationId);
    const deviceId = randomUUID();
    const capabilities = uniqueCapabilities(input.capabilities as SupportCapability[]);
    const context = safeObject(input.context);
    const result = await db.execute(sql`
      INSERT INTO support_devices
        (device_id, tenant_id, enrolled_by, installation_hash, display_name, device_class,
         platform, browser, agent_version, capabilities, last_context)
      VALUES
        (${deviceId}, ${ctx.tenantId}, ${Number(ctx.user.id)}, ${hash}, ${input.displayName}, ${input.deviceClass},
         ${input.platform ?? null}, ${input.browser ?? null}, ${input.agentVersion ?? null},
         ${JSON.stringify(capabilities)}::jsonb, ${JSON.stringify(context)}::jsonb)
      ON CONFLICT (tenant_id, installation_hash) DO UPDATE SET
        display_name = EXCLUDED.display_name, device_class = EXCLUDED.device_class,
        platform = EXCLUDED.platform, browser = EXCLUDED.browser,
        agent_version = EXCLUDED.agent_version, capabilities = EXCLUDED.capabilities,
        last_context = EXCLUDED.last_context, last_seen_at = now(), updated_at = now(),
        trust_state = CASE WHEN support_devices.trust_state = 'REVOKED' THEN 'REVOKED' ELSE support_devices.trust_state END
      RETURNING device_id, trust_state, last_seen_at
    `);
    const device = result.rows[0] as { device_id: string; trust_state: string; last_seen_at: string };
    await audit("support_device_seen", ctx.tenantId, Number(ctx.user.id), "support_device", device.device_id, { deviceClass: input.deviceClass });
    return device;
  }),

  createCase: tenantProcedure.input(z.object({
    deviceId: idSchema.optional(),
    caseType: z.enum(["INCIDENT", "USAGE", "INTEGRATION", "FEATURE_REQUEST"]),
    severity: z.enum(["NORMAL", "HIGH", "CRITICAL"]).default("NORMAL"),
    title: z.string().trim().min(4).max(160),
    description: z.string().trim().min(8).max(4000),
  })).mutation(async ({ ctx, input }) => {
    const db = await database();
    if (input.deviceId) {
      const owned = await db.execute(sql`SELECT 1 FROM support_devices WHERE device_id = ${input.deviceId} AND tenant_id = ${ctx.tenantId}
        AND (${ctx.user.role === "admin"} OR enrolled_by = ${Number(ctx.user.id)}) AND trust_state <> 'REVOKED'`);
      if (!owned.rows[0]) fail("BAD_REQUEST", "الجهاز غير مسجل لهذه المؤسسة");
    }
    const caseId = randomUUID();
    await db.execute(sql`
      INSERT INTO support_cases (case_id, tenant_id, requested_by, device_id, case_type, severity, title, description)
      VALUES (${caseId}, ${ctx.tenantId}, ${Number(ctx.user.id)}, ${input.deviceId ?? null}, ${input.caseType}, ${input.severity}, ${input.title}, ${input.description})
    `);
    await audit("support_case_created", ctx.tenantId, Number(ctx.user.id), "support_case", caseId, { caseType: input.caseType, severity: input.severity });
    return { caseId, status: "OPEN" as const };
  }),

  myWorkspace: tenantProcedure.query(async ({ ctx }) => {
    const canManageAll = ctx.user.role === "admin";
    const [devices, cases, sessions, actions] = await Promise.all([
      rows(sql`SELECT device_id, display_name, device_class, platform, browser, agent_version, capabilities, trust_state, last_context, last_seen_at
        FROM support_devices WHERE tenant_id = ${ctx.tenantId} AND (${canManageAll} OR enrolled_by = ${Number(ctx.user.id)}) ORDER BY last_seen_at DESC`),
      rows(sql`SELECT case_id, device_id, case_type, severity, title, description, status, resolution_summary, created_at, updated_at
        FROM support_cases WHERE tenant_id = ${ctx.tenantId} AND (${canManageAll} OR requested_by = ${Number(ctx.user.id)}) ORDER BY created_at DESC LIMIT 50`),
      rows(sql`SELECT s.session_id, s.case_id, s.device_id, s.mode, s.requested_capabilities, s.approved_capabilities, s.status,
        s.consented_at, s.consent_expires_at, s.screen_share_state, s.created_at
        FROM support_sessions s JOIN support_cases c ON c.case_id = s.case_id AND c.tenant_id = s.tenant_id
        WHERE s.tenant_id = ${ctx.tenantId} AND (${canManageAll} OR c.requested_by = ${Number(ctx.user.id)}) ORDER BY s.created_at DESC LIMIT 50`),
      rows(sql`SELECT a.action_id, a.case_id, a.session_id, a.device_id, a.action_type, a.risk_level, a.parameters, a.status,
        a.result, a.requested_at, a.approved_at, a.started_at, a.completed_at, a.expires_at
        FROM support_actions a JOIN support_cases c ON c.case_id = a.case_id AND c.tenant_id = a.tenant_id
        WHERE a.tenant_id = ${ctx.tenantId} AND (${canManageAll} OR c.requested_by = ${Number(ctx.user.id)}) ORDER BY a.requested_at DESC LIMIT 100`),
    ]);
    return { devices, cases, sessions, actions };
  }),

  // Preview only: explicit owner/user-selected business calendar; no external calls or writes.
  slaWorkspace: tenantProcedure.input(z.object({
    workingDays: z.array(z.number().int().min(0).max(6)).min(1).max(7),
    startMinute: z.number().int().min(0).max(1439),
    endMinute: z.number().int().min(1).max(1440),
    targetMinutes: z.number().int().min(1).max(10080).default(1440),
    holidays: z.array(z.string().refine(validDay)).max(90).default([]),
    heartbeatFreshnessMinutes: z.number().int().min(1).max(1440).default(15),
  })).query(async ({ ctx, input }) => {
    if (!validCalendar(input)) fail("BAD_REQUEST", "INVALID_SUPPORT_CALENDAR");
    const now = Date.now();
    const canManageAll = ctx.user.role === "admin";
    const cases = await rows<{
      case_id: string; device_id: string | null; severity: string; status: string;
      created_ms: string | number | null; trust_state: string | null;
      last_seen_ms: string | number | null;
    }>(sql`
      SELECT c.case_id, c.device_id, c.severity, c.status,
        (EXTRACT(EPOCH FROM c.created_at) * 1000)::bigint AS created_ms,
        d.trust_state, (EXTRACT(EPOCH FROM d.last_seen_at) * 1000)::bigint AS last_seen_ms
      FROM support_cases c
      LEFT JOIN support_devices d ON d.device_id = c.device_id AND d.tenant_id = c.tenant_id
      WHERE c.tenant_id = ${ctx.tenantId} AND (${canManageAll} OR c.requested_by = ${Number(ctx.user.id)})
        AND c.status NOT IN ('CLOSED','RESOLVED')
      ORDER BY c.created_at, c.case_id LIMIT 101
    `);
    return {
      asOf: new Date(now).toISOString(), timezone: "Asia/Riyadh" as const,
      policySource: "REQUEST_PREVIEW_NOT_CONTRACT_ENFORCEMENT" as const,
      truncated: cases.length > 100,
      cases: cases.slice(0, 100).map(c => ({
        caseId: c.case_id, severity: c.severity, status: c.status, deviceId: c.device_id,
        timing: supportTiming(c.created_ms, now, input),
        device: deviceHeartbeat(c.device_id !== null, c.trust_state, c.last_seen_ms, now, input.heartbeatFreshnessMinutes),
      })),
    };
  }),

  supportQueue: platformSupportProcedure.query(async () => ({
    cases: await rows(sql`
      SELECT c.case_id, c.tenant_id, t.name AS tenant_name, c.device_id, c.case_type, c.severity,
             c.title, c.description, c.status, c.assigned_support_user_id, c.created_at, c.updated_at,
             d.display_name AS device_name, d.device_class, d.platform, d.browser, d.last_context, d.last_seen_at
      FROM support_cases c
      JOIN tenants t ON t.id = c.tenant_id
      LEFT JOIN support_devices d ON d.device_id = c.device_id AND d.tenant_id = c.tenant_id
      WHERE c.status NOT IN ('CLOSED','RESOLVED')
      ORDER BY CASE c.severity WHEN 'CRITICAL' THEN 0 WHEN 'HIGH' THEN 1 ELSE 2 END, c.created_at
      LIMIT 100
    `),
  })),

  supportCaseWorkspace: platformSupportProcedure.input(z.object({ caseId: idSchema })).query(async ({ ctx, input }) => {
    const supportCase = await loadCase(input.caseId);
    const isOwner = isPlatformOwnerIdentity({ id: Number(ctx.user.id), role: ctx.user.role });
    if (!isOwner && supportCase.assigned_support_user_id !== null && supportCase.assigned_support_user_id !== Number(ctx.user.id)) {
      fail("FORBIDDEN", "طلب الدعم مسند إلى عضو دعم آخر");
    }
    const [caseRows, sessions, actions] = await Promise.all([
      rows(sql`
        SELECT c.case_id, c.tenant_id, t.name AS tenant_name, c.device_id, c.case_type,
               c.severity, c.title, c.description, c.status, c.assigned_support_user_id,
               c.created_at, c.updated_at, d.display_name AS device_name,
               d.device_class, d.platform, d.browser, d.agent_version, d.last_context, d.last_seen_at
        FROM support_cases c JOIN tenants t ON t.id = c.tenant_id
        LEFT JOIN support_devices d ON d.device_id = c.device_id AND d.tenant_id = c.tenant_id
        WHERE c.case_id = ${input.caseId} LIMIT 1
      `),
      rows(sql`SELECT session_id, device_id, requested_by_support_user_id, mode, requested_capabilities,
        approved_capabilities, status, consented_at, consent_expires_at, screen_share_state, created_at
        FROM support_sessions WHERE case_id = ${input.caseId} AND tenant_id = ${supportCase.tenant_id}
        ORDER BY created_at DESC`),
      rows(sql`SELECT action_id, session_id, device_id, action_type, risk_level, parameters, status, result,
        requested_at, approved_at, started_at, completed_at, expires_at
        FROM support_actions WHERE case_id = ${input.caseId} AND tenant_id = ${supportCase.tenant_id}
        ORDER BY requested_at DESC`),
    ]);
    return { case: caseRows[0], sessions, actions };
  }),

  requestSession: platformSupportProcedure.input(z.object({
    caseId: idSchema,
    deviceId: idSchema,
    mode: modeSchema,
    capabilities: z.array(capabilitySchema).min(1).max(SUPPORT_CAPABILITIES.length),
  })).mutation(async ({ ctx, input }) => {
    const db = await database();
    const supportCase = await loadCase(input.caseId);
    if (["CLOSED", "RESOLVED"].includes(supportCase.status)) fail("PRECONDITION_FAILED", "طلب الدعم مغلق");
    const isOwner = isPlatformOwnerIdentity({ id: Number(ctx.user.id), role: ctx.user.role });
    if (!isOwner && supportCase.assigned_support_user_id !== null && supportCase.assigned_support_user_id !== Number(ctx.user.id)) {
      fail("FORBIDDEN", "طلب الدعم مسند إلى عضو دعم آخر");
    }
    const device = await db.execute(sql`SELECT 1 FROM support_devices WHERE device_id = ${input.deviceId} AND tenant_id = ${supportCase.tenant_id} AND trust_state <> 'REVOKED'`);
    if (!device.rows[0]) fail("BAD_REQUEST", "الجهاز لا يتبع المؤسسة صاحبة الطلب");
    const capabilities = uniqueCapabilities(input.capabilities as SupportCapability[]);
    const sessionId = randomUUID();
    await db.transaction(async tx => {
      await tx.execute(sql`
        INSERT INTO support_sessions
          (session_id, tenant_id, case_id, device_id, requested_by_support_user_id, mode, requested_capabilities)
        VALUES (${sessionId}, ${supportCase.tenant_id}, ${input.caseId}, ${input.deviceId}, ${Number(ctx.user.id)}, ${input.mode}, ${JSON.stringify(capabilities)}::jsonb)
      `);
      await tx.execute(sql`
        UPDATE support_cases SET status = 'WAITING_CUSTOMER', assigned_support_user_id = ${Number(ctx.user.id)}, updated_at = now()
        WHERE case_id = ${input.caseId}
      `);
    });
    await audit("support_session_requested", supportCase.tenant_id, Number(ctx.user.id), "support_session", sessionId, { mode: input.mode, capabilities });
    return { sessionId, status: "AWAITING_CUSTOMER_APPROVAL" as const };
  }),

  approveSession: tenantProcedure.input(z.object({
    sessionId: idSchema,
    approvedCapabilities: z.array(capabilitySchema).min(1).max(SUPPORT_CAPABILITIES.length),
    durationMinutes: z.number().int().min(5).max(60).default(30),
  })).mutation(async ({ ctx, input }) => {
    const db = await database();
    const session = await loadSession(input.sessionId);
    await assertCustomerCaseActor(ctx.user as UserIdentity, session.case_id, session.tenant_id);
    if (session.status !== "AWAITING_CUSTOMER_APPROVAL") fail("PRECONDITION_FAILED", "الجلسة ليست بانتظار الموافقة");
    const requested = new Set(session.requested_capabilities);
    const approved = uniqueCapabilities(input.approvedCapabilities as SupportCapability[]);
    if (approved.some(capability => !requested.has(capability))) fail("BAD_REQUEST", "لا يمكن منح صلاحية لم يطلبها فريق الدعم");
    const expiresAt = new Date(Date.now() + input.durationMinutes * 60_000);
    await db.transaction(async tx => {
      await tx.execute(sql`
        UPDATE support_sessions SET status = 'ACTIVE', approved_by_user_id = ${Number(ctx.user.id)},
          approved_capabilities = ${JSON.stringify(approved)}::jsonb, consent_version = 'HRB_SUPPORT_CONSENT_V1',
          consented_at = now(), consent_expires_at = ${expiresAt},
          screen_share_state = ${approved.includes("screen:view") ? "AWAITING_CLIENT" : "OFF"}, updated_at = now()
        WHERE session_id = ${session.session_id} AND tenant_id = ${ctx.tenantId}
      `);
      await tx.execute(sql`UPDATE support_cases SET status = 'IN_PROGRESS', updated_at = now() WHERE case_id = ${session.case_id} AND tenant_id = ${ctx.tenantId}`);
    });
    await audit("support_session_consented", ctx.tenantId, Number(ctx.user.id), "support_session", session.session_id, { approvedCapabilities: approved, durationMinutes: input.durationMinutes });
    return { sessionId: session.session_id, status: "ACTIVE" as const, approvedCapabilities: approved, expiresAt: expiresAt.toISOString() };
  }),

  revokeSession: tenantProcedure.input(z.object({ sessionId: idSchema })).mutation(async ({ ctx, input }) => {
    const db = await database();
    const session = await loadSession(input.sessionId);
    await assertCustomerCaseActor(ctx.user as UserIdentity, session.case_id, session.tenant_id);
    await db.transaction(async tx => {
      await tx.execute(sql`UPDATE support_sessions SET status = 'REVOKED', revoked_at = now(), screen_share_state = 'ENDED', updated_at = now() WHERE session_id = ${session.session_id} AND tenant_id = ${ctx.tenantId}`);
      await tx.execute(sql`UPDATE support_actions SET status = 'CANCELLED', updated_at = now() WHERE session_id = ${session.session_id} AND tenant_id = ${ctx.tenantId} AND status IN ('AWAITING_CUSTOMER_APPROVAL','QUEUED','RUNNING')`);
      await tx.execute(sql`UPDATE support_signals SET expires_at = now() WHERE session_id = ${session.session_id} AND tenant_id = ${ctx.tenantId}`);
    });
    await audit("support_session_revoked", ctx.tenantId, Number(ctx.user.id), "support_session", session.session_id);
    return { revoked: true };
  }),

  requestAction: platformSupportProcedure.input(z.object({
    sessionId: idSchema,
    action: actionSchema,
    parameters: actionParametersSchema.default({}),
    idempotencyKey: z.string().trim().min(8).max(128),
  })).mutation(async ({ ctx, input }) => {
    const db = await database();
    const session = await loadSession(input.sessionId);
    await assertSessionActor(ctx.user as UserIdentity, session);
    activeSession(session);
    const decision = actionAllowedBySession(input.action as SupportAction, session.approved_capabilities);
    if (!decision.allowed) fail("PRECONDITION_FAILED", decision.reason ?? "الإجراء غير مسموح");
    if (["RECONNECT_INTEGRATION", "UNLINK_INTEGRATION"].includes(input.action) && !input.parameters.integrationId) {
      fail("BAD_REQUEST", "حدد الموصل المطلوب دون إرسال أي مفتاح أو سر");
    }
    const actionId = randomUUID();
    const status = decision.policy.customerApprovalPerAction ? "AWAITING_CUSTOMER_APPROVAL" : "QUEUED";
    const expiresAt = new Date(Math.min(new Date(session.consent_expires_at!).getTime(), Date.now() + 15 * 60_000));
    const parameters = safeObject(input.parameters);
    try {
      await db.execute(sql`
        INSERT INTO support_actions
          (action_id, tenant_id, case_id, session_id, device_id, requested_by_support_user_id,
           action_type, risk_level, parameters, status, idempotency_key, expires_at)
        VALUES (${actionId}, ${session.tenant_id}, ${session.case_id}, ${session.session_id}, ${session.device_id}, ${Number(ctx.user.id)},
          ${input.action}, ${decision.policy.risk}, ${JSON.stringify(parameters)}::jsonb, ${status}, ${input.idempotencyKey}, ${expiresAt})
      `);
    } catch (error) {
      const existing = await db.execute(sql`SELECT action_id, status FROM support_actions WHERE tenant_id = ${session.tenant_id} AND idempotency_key = ${input.idempotencyKey} LIMIT 1`);
      if (existing.rows[0]) return existing.rows[0];
      throw error;
    }
    await audit("support_action_requested", session.tenant_id, Number(ctx.user.id), "support_action", actionId, { action: input.action, risk: decision.policy.risk, status });
    return { actionId, status, risk: decision.policy.risk };
  }),

  approveAction: tenantProcedure.input(z.object({ actionId: idSchema, approve: z.boolean() })).mutation(async ({ ctx, input }) => {
    const db = await database();
    const actionScope = await db.execute(sql`SELECT case_id FROM support_actions WHERE action_id = ${input.actionId} AND tenant_id = ${ctx.tenantId} LIMIT 1`);
    const caseId = (actionScope.rows[0] as { case_id?: string } | undefined)?.case_id;
    if (!caseId) fail("NOT_FOUND", "أمر الدعم غير موجود");
    await assertCustomerCaseActor(ctx.user as UserIdentity, caseId, ctx.tenantId);
    const result = await db.execute(sql`
      UPDATE support_actions SET status = ${input.approve ? "QUEUED" : "DENIED"},
        approved_by_user_id = ${input.approve ? Number(ctx.user.id) : null},
        approved_at = ${input.approve ? new Date() : null}, updated_at = now()
      WHERE action_id = ${input.actionId} AND tenant_id = ${ctx.tenantId}
        AND status = 'AWAITING_CUSTOMER_APPROVAL' AND expires_at > now()
      RETURNING action_id, action_type, status
    `);
    const action = result.rows[0] as { action_id: string; action_type: string; status: string } | undefined;
    if (!action) fail("PRECONDITION_FAILED", "الأمر غير موجود أو لم يعد ينتظر الموافقة");
    await audit(input.approve ? "support_action_approved" : "support_action_denied", ctx.tenantId, Number(ctx.user.id), "support_action", input.actionId, { action: action.action_type });
    return action;
  }),

  claimBrowserAction: tenantProcedure.input(z.object({ deviceId: idSchema })).mutation(async ({ ctx, input }) => {
    const db = await database();
    const deviceScope = await db.execute(sql`SELECT enrolled_by FROM support_devices WHERE device_id = ${input.deviceId} AND tenant_id = ${ctx.tenantId} LIMIT 1`);
    const enrolledBy = Number((deviceScope.rows[0] as { enrolled_by?: number } | undefined)?.enrolled_by ?? 0);
    if (!enrolledBy || (ctx.user.role !== "admin" && enrolledBy !== Number(ctx.user.id))) fail("FORBIDDEN", "الجهاز مسجل لمستخدم آخر");
    const result = await db.execute(sql`
      WITH candidate AS (
        SELECT a.action_id FROM support_actions a
        JOIN support_sessions s ON s.session_id = a.session_id AND s.tenant_id = a.tenant_id
        WHERE a.tenant_id = ${ctx.tenantId} AND a.device_id = ${input.deviceId}
          AND a.status = 'QUEUED' AND a.expires_at > now()
          AND s.status = 'ACTIVE' AND s.consent_expires_at > now()
          AND a.action_type IN ('COLLECT_DIAGNOSTICS','CHECK_CONNECTIVITY','REFRESH_APPLICATION','CLEAR_APPLICATION_CACHE','RELOAD_CONFIGURATION')
        ORDER BY a.requested_at
        LIMIT 1 FOR UPDATE SKIP LOCKED
      )
      UPDATE support_actions a SET status = 'RUNNING', started_at = now(), updated_at = now()
      FROM candidate WHERE a.action_id = candidate.action_id
      RETURNING a.action_id, a.action_type, a.parameters, a.expires_at
    `);
    return { action: result.rows[0] ?? null };
  }),

  reportActionResult: tenantProcedure.input(z.object({
    actionId: idSchema,
    success: z.boolean(),
    result: z.object({
      code: z.string().max(80),
      message: z.string().max(500),
      facts: z.array(z.string().max(500)).max(30).default([]),
      measurements: z.record(z.string(), z.union([z.string().max(500), z.number(), z.boolean(), z.null()])).default({}),
    }).strict(),
  })).mutation(async ({ ctx, input }) => {
    const db = await database();
    const actionScope = await db.execute(sql`SELECT case_id FROM support_actions WHERE action_id = ${input.actionId} AND tenant_id = ${ctx.tenantId} LIMIT 1`);
    const caseId = (actionScope.rows[0] as { case_id?: string } | undefined)?.case_id;
    if (!caseId) fail("NOT_FOUND", "أمر الدعم غير موجود");
    await assertCustomerCaseActor(ctx.user as UserIdentity, caseId, ctx.tenantId);
    const safeResult = safeObject(input.result);
    const updated = await db.execute(sql`
      UPDATE support_actions SET status = ${input.success ? "SUCCEEDED" : "FAILED"},
        result = ${JSON.stringify(safeResult)}::jsonb, completed_at = now(), updated_at = now()
      WHERE action_id = ${input.actionId} AND tenant_id = ${ctx.tenantId} AND status = 'RUNNING'
      RETURNING action_id, action_type, status, case_id
    `);
    const action = updated.rows[0] as { action_id: string; action_type: string; status: string; case_id: string } | undefined;
    if (!action) fail("PRECONDITION_FAILED", "الأمر ليس في حالة تنفيذ لهذا الجهاز");
    await audit("support_action_result", ctx.tenantId, Number(ctx.user.id), "support_action", input.actionId, { action: action.action_type, status: action.status, resultCode: input.result.code });
    return action;
  }),

  caseEvidence: publicProcedure.input(z.object({ caseId: idSchema })).query(async ({ ctx, input }) => {
    const user = ctx.user as UserIdentity;
    const supportCase = await loadCase(input.caseId);
    if (supportIdentity(user)) {
      if (!isPlatformOwnerIdentity({ id: Number(user.id), role: user.role })
          && supportCase.assigned_support_user_id !== null
          && supportCase.assigned_support_user_id !== Number(user.id)) fail("FORBIDDEN", "طلب الدعم مسند إلى عضو آخر");
    } else {
      await assertCustomerCaseActor(user, supportCase.case_id, supportCase.tenant_id);
    }
    const [device, actions] = await Promise.all([
      rows<Record<string, unknown>>(sql`SELECT display_name, device_class, platform, browser, agent_version, trust_state, last_context, last_seen_at FROM support_devices WHERE device_id = (SELECT device_id FROM support_cases WHERE case_id = ${input.caseId}) AND tenant_id = ${supportCase.tenant_id}`),
      rows<Record<string, unknown>>(sql`SELECT action_type, status, result, completed_at FROM support_actions WHERE case_id = ${input.caseId} AND tenant_id = ${supportCase.tenant_id} ORDER BY requested_at DESC LIMIT 30`),
    ]);
    const facts: string[] = [];
    if (device[0]) facts.push("تم التعرف على الجهاز من جلسة HRB الموثقة", `آخر ظهور مسجل: ${String(device[0].last_seen_at)}`);
    for (const action of actions) {
      if (action.status === "SUCCEEDED" || action.status === "FAILED") facts.push(`${String(action.action_type)}: ${String(action.status)}`);
    }
    return {
      caseId: input.caseId,
      facts,
      device: device[0] ?? null,
      actionResults: actions,
      unknowns: [
        ...(device[0] ? [] : ["لم يُربط جهاز موثّق بالطلب"]),
        ...(actions.length ? [] : ["لم تُنفذ فحوص تشخيصية بعد"]),
      ],
      inferencePolicy: "لا تُعرض فرضية على أنها حقيقة؛ القرار يبنى على نتيجة فحص أو مشاهدة وافق عليها المشترك",
    };
  }),

  iceConfiguration: publicProcedure.input(z.object({ sessionId: idSchema })).query(async ({ ctx, input }) => {
    const session = await loadSession(input.sessionId);
    await assertSessionActor(ctx.user as UserIdentity, session);
    activeSession(session);
    if (!session.approved_capabilities.includes("screen:view")) fail("FORBIDDEN", "المشترك لم يوافق على مشاهدة الشاشة");
    const iceServers = parseIceServers();
    return { iceServers, relayConfigured: iceServers.some(server => JSON.stringify(server.urls).includes("turn:")) };
  }),

  postSignal: publicProcedure.input(z.object({
    sessionId: idSchema,
    type: signalTypeSchema,
    payload: z.unknown(),
  })).mutation(async ({ ctx, input }) => {
    const user = ctx.user as UserIdentity;
    const db = await database();
    const session = await loadSession(input.sessionId);
    const actor = await assertSessionActor(user, session);
    activeSession(session);
    if (!session.approved_capabilities.includes("screen:view")) fail("FORBIDDEN", "المشترك لم يوافق على مشاهدة الشاشة");
    const serialized = JSON.stringify(input.payload ?? {});
    if (serialized.length > 60_000) fail("BAD_REQUEST", "رسالة الاتصال أكبر من الحد المسموح");
    const expiresAt = new Date(Date.now() + 10 * 60_000);
    const inserted = await db.execute(sql`
      INSERT INTO support_signals (tenant_id, session_id, sender_user_id, signal_type, payload, expires_at)
      VALUES (${session.tenant_id}, ${session.session_id}, ${Number(user.id)}, ${input.type}, ${serialized}::jsonb, ${expiresAt})
      RETURNING signal_id
    `);
    if (input.type === "SCREEN_STARTED" || input.type === "SCREEN_STOPPED") {
      await db.execute(sql`UPDATE support_sessions SET screen_share_state = ${input.type === "SCREEN_STARTED" ? "LIVE" : "ENDED"}, updated_at = now() WHERE session_id = ${session.session_id}`);
      await audit(input.type === "SCREEN_STARTED" ? "support_screen_started" : "support_screen_stopped", session.tenant_id, Number(user.id), "support_session", session.session_id, { actor });
    }
    return { signalId: Number((inserted.rows[0] as { signal_id: unknown }).signal_id) };
  }),

  readSignals: publicProcedure.input(z.object({
    sessionId: idSchema,
    afterId: z.number().int().nonnegative().default(0),
  })).query(async ({ ctx, input }) => {
    const session = await loadSession(input.sessionId);
    const actor = await assertSessionActor(ctx.user as UserIdentity, session);
    activeSession(session);
    const result = await rows<{ signal_id: number; signal_type: string; payload: unknown; sender_user_id: number; created_at: string }>(sql`
      SELECT signal_id, signal_type, payload, sender_user_id, created_at
      FROM support_signals
      WHERE session_id = ${session.session_id} AND tenant_id = ${session.tenant_id}
        AND signal_id > ${input.afterId} AND expires_at > now()
      ORDER BY signal_id LIMIT 100
    `);
    return { actor, signals: result, nextCursor: result.length ? Number(result[result.length - 1].signal_id) : input.afterId };
  }),
});
