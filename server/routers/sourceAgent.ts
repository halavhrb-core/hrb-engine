import { readCoordinatorStatus } from "../_core/coordinatorStatus";
/**
 * TASK 10: Source-Grounded Agent Runtime E2E
 *
 * Agent Routing → Retrieve VERIFIED Sources → G1→G2→G3→G4→G5 → Answer or Refuse
 *
 * DENIED: public web, model memory, unapproved connector, cross-agent memory,
 *         PENDING/REVOKED/EXPIRED sources
 *
 * Every evidence answer includes source identity + SHA-256. Safe runtime status is
 * returned separately from source evidence and never includes credential values.
 */
import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { isDammamRuntime, zoneOf } from "../_core/agentZones";
import { resolveTenantId, type TenantAwareUser } from "../_core/tenant";
import { readTenantPriceAudit } from "../_core/tenantPriceAudit";
import { auditBusinessSources, missionCatalog, runMissionSourceAudit } from "../_core/agentMissions";
import { sql } from "drizzle-orm";
import { platformOwnerProcedure, router } from "../_core/trpc";
import { getDb } from "../db";
import { answerFromPrivateSources, isCredentialRequest, listPrivateSourceBoundAgents } from "../_core/sourceBoundAgents";

type PrivateAgent = ReturnType<typeof listPrivateSourceBoundAgents>[number];

const tenantEvidence = z.object({
  source_id: z.string().max(128).regex(/^[A-Za-z0-9][A-Za-z0-9._-]*$/),
  classification: z.literal("TENANT_APPROVED_SOURCE"),
  version: z.number().int().positive(),
  sha256: z.string().regex(/^[a-f0-9]{64}$/i),
  tags: z.array(z.string().min(1)),
});

function tenantCandidate(user: TenantAwareUser) {
  if (user.status !== "active" || !user.openId?.trim()) return null;
  try {
    return resolveTenantId(user);
  } catch (error) {
    if (error instanceof TRPCError && error.code === "FORBIDDEN") return null;
    throw error;
  }
}

// A server-issued session establishes identity. Recheck active membership in
// the same query as the evidence to reject revoked or stale session scopes.
async function readTenantEvidence(agent: PrivateAgent, user: TenantAwareUser) {
  if (zoneOf(agent.id) !== "sovereign" || !isDammamRuntime()) return [];
  const tenantId = tenantCandidate(user);
  if (!tenantId) return [];

  const db = await getDb();
  if (!db) return [];
  const result = await db.execute(sql`
    SELECT sr.source_id, sr.classification, sr.tags, sv.version, sv.sha256
    FROM tenant_memberships tm
    JOIN tenants t ON t.id = tm.tenant_id AND t.is_active = true
    JOIN source_registry sr ON sr.tenant_id = tm.tenant_id
    JOIN source_versions sv ON sv.source_id = sr.source_id
      AND sv.tenant_id = sr.tenant_id AND sv.version = sr.current_version
    WHERE tm.user_open_id = ${user.openId} AND tm.status = 'active'
      AND tm.tenant_id = ${tenantId}
      AND sr.classification = 'TENANT_APPROVED_SOURCE'
      AND sr.status = 'VERIFIED' AND sr.revoked_at IS NULL
      AND (sr.expires_at IS NULL OR sr.expires_at > ${Date.now()})
      AND sv.status = 'VERIFIED' AND sv.verified_at IS NOT NULL AND sv.verified_by IS NOT NULL
      AND sv.rejected_at IS NULL AND sv.superseded_at IS NULL
    ORDER BY sr.created_at DESC
  `);

  return result.rows.flatMap(row => {
    let tags = row.tags;
    if (typeof tags === "string") {
      try { tags = JSON.parse(tags); } catch { return []; }
    }
    const evidence = tenantEvidence.safeParse({ ...row, tags });
    if (!evidence.success) return [];
    const item = evidence.data;
    if (!agent.source_tags.some(tag => item.tags.includes(tag))) return [];
    return [{
      source_id: item.source_id,
      source_type: item.classification,
      version: item.version,
      sha256: item.sha256,
      status: "VERIFIED" as const,
      storage: "postgresql" as const,
    }];
  });
}

async function readSafeOwnerRuntimeStatus(user: TenantAwareUser) {
  if (!isDammamRuntime()) throw new TRPCError({ code: "FORBIDDEN" });
  const tenantId = tenantCandidate(user);
  const db = tenantId ? await getDb() : null;
  let microsoftLogin = {
    provider_enabled: false,
    allow_personal_accounts: false,
    allow_org_accounts: false,
    observed: false,
  };

  if (db) {
    try {
      const ms = await db.execute(sql`
        SELECT op.is_enabled, op.allow_personal_accounts, op.allow_org_accounts
        FROM oauth_providers op
        JOIN tenant_memberships tm ON tm.tenant_id = op.tenant_id
        JOIN tenants t ON t.id = tm.tenant_id AND t.is_active = true
        WHERE tm.user_open_id = ${user.openId} AND tm.status = 'active'
          AND tm.tenant_id = ${tenantId} AND op.provider = 'microsoft'
        ORDER BY op.updated_at DESC
        LIMIT 1
      `);
      const row = ms.rows[0] as any;
      if (row) {
        microsoftLogin = {
          provider_enabled: Boolean(row.is_enabled),
          allow_personal_accounts: Boolean(row.allow_personal_accounts),
          allow_org_accounts: Boolean(row.allow_org_accounts),
          observed: true,
        };
      }
    } catch {
      // Runtime status is advisory metadata. Evidence answers must continue to
      // fail/answer according to source governance even if this safe probe fails.
    }
  }

  const ownerExecutionEnabled = process.env.HRB_OWNER_EXECUTION_ENABLED === "true";
  const ownerExecutionEndpointConfigured = Boolean(process.env.HRB_OWNER_EXECUTION_N8N_URL?.trim());
  const ownerExecutionCredentialConfigured = Boolean(process.env.HRB_OWNER_EXECUTION_N8N_TOKEN?.trim());

  return {
    checked_at: new Date().toISOString(),
    microsoft_login: {
      ...microsoftLogin,
      role_policy: "PROVISIONED_USER_KEEPS_HRB_ROLE" as const,
      auto_admin: false,
      unknown_user_auto_create: false,
    },
    owner_execution: {
      enabled: ownerExecutionEnabled,
      endpoint_configured: ownerExecutionEndpointConfigured,
      credential_configured: ownerExecutionCredentialConfigured,
      state: ownerExecutionEnabled && ownerExecutionEndpointConfigured && ownerExecutionCredentialConfigured
        ? "CONFIGURED_REQUIRES_E2E_PROOF" as const
        : "DISABLED_FAIL_CLOSED" as const,
    },
    action_executors: {
      microsoft: process.env.HRB_MICROSOFT_EXECUTION_ENABLED === "true",
      github: process.env.HRB_GITHUB_EXECUTION_ENABLED === "true",
      hrb705: process.env.HRB705_EXECUTION_ENABLED === "true",
      google_gemini: process.env.HRB_GEMINI_EXECUTION_ENABLED === "true",
    },
    google_maps_server: {
      enabled: process.env.HRB_GOOGLE_MAPS_SERVER_ENABLED === "true",
      credential_configured: Boolean(process.env.GOOGLE_MAPS_SERVER_API_KEY?.trim()),
    },
    secret_values_included: false,
  };
}

export const sourceAgentRouter = router({
  coordinatorStatus: platformOwnerProcedure.query(() => {
    if (process.env.HRB_RUNTIME_ZONE !== "control") throw new TRPCError({ code: "FORBIDDEN" });
    return readCoordinatorStatus(listPrivateSourceBoundAgents());
  }),
  /** Ask a source-grounded platform-owner agent a question. */
  ask: platformOwnerProcedure
    .input(z.object({
      question: z.string().trim().min(1).max(2000),
      agentId: z.string().trim().min(1).max(80).optional(),
    }).strict())
    .mutation(async ({ ctx, input }) => {
      try {
        const result = answerFromPrivateSources(input.question, input.agentId);
        const agent = listPrivateSourceBoundAgents().find(item => item.id === result.agent_id);
        if (!agent || (input.agentId && input.agentId !== agent.id)) throw new Error("SOURCE_AGENT_NOT_FOUND");
        const denied = isCredentialRequest(input.question);
        const evidence = denied ? [] : await readTenantEvidence(agent, ctx.user);
        // Run an independent read-only comparison on authenticated agent queries.
        // Never convert a file/source refusal into approval based on market data.
        const auditRequested = !denied && (agent.id === "inventory" || agent.id === "tenant-context")
          && isDammamRuntime() && tenantCandidate(ctx.user);
        const priceAudit = auditRequested ? await readTenantPriceAudit(ctx.user).catch(error => {
          if (error instanceof TRPCError && error.code === "FORBIDDEN") return undefined;
          return { status: "AUDIT_UNAVAILABLE" as const };
        }) : undefined;
        if (evidence.length) {
          return {
            ...result,
            status: "ANSWERABLE" as const,
            answer: agent.tenant_only || !result.evidence.length
              ? `تم العثور على ${evidence.length} مصدر/مصادر منشأة متحققة ومطابقة للغرض. يعرض وكيل سياق المنشأة الأدلة فقط ضمن عضوية المستأجر المثبتة، ولا يستخدم ملفات عامة أو ذاكرة وكيل آخر.`
              : result.answer,
            pg_evidence: evidence,
            evidence_count: result.evidence.length + evidence.length,
            tenant_scope: "SERVER_VERIFIED_MEMBERSHIP" as const,
            runtime_status: await readSafeOwnerRuntimeStatus(ctx.user),
            price_audit: priceAudit,
          };
        }
        return {
          ...result,
          pg_evidence: [],
          evidence_count: result.evidence.length,
          price_audit: priceAudit,
          tenant_scope: priceAudit && "snapshot" in priceAudit
            ? "SERVER_VERIFIED_MEMBERSHIP" as const
            : "FILE_SOURCES_ONLY" as const,
        };
      } catch (error: any) {
        if (error?.message === "SOURCE_GOVERNANCE_POLICY_INVALID") {
          return {
            policy: "HRB_SOURCE_BOUND_V1" as const,
            status: "GOVERNANCE_ERROR" as const,
            answer: "خطأ في سياسة الحوكمة. تحقق من config/source-governance.json.",
            evidence: [],
            pg_evidence: [],
            evidence_count: 0,
            tenant_scope: "FILE_SOURCES_ONLY" as const,
            restrictions: { external_web: "DENY" as const, external_knowledge: "DENY" as const, model_synthesis: "NOT_USED" as const },
          };
        }
        if (error?.message === "SOURCE_AGENT_NOT_FOUND") {
          return {
            policy: "HRB_SOURCE_BOUND_V1" as const,
            status: "AGENT_NOT_FOUND" as const,
            answer: "لم يتم العثور على وكيل مناسب لهذا السؤال.",
            evidence: [],
            pg_evidence: [],
            evidence_count: 0,
            tenant_scope: "FILE_SOURCES_ONLY" as const,
            restrictions: { external_web: "DENY" as const, external_knowledge: "DENY" as const, model_synthesis: "NOT_USED" as const },
          };
        }
        throw error;
      }
    }),

  /** List all private owner agents for the platform owner only. */
  missions: platformOwnerProcedure.query(() => ({
    missions: missionCatalog(),
    coordinatorAvailable: process.env.HRB_RUNTIME_ZONE === "control",
  })),

  auditBusinessSources: platformOwnerProcedure.input(z.void()).mutation(() => {
    if (process.env.HRB_APP_SCOPE !== "business") throw new TRPCError({ code: "FORBIDDEN" });
    return auditBusinessSources();
  }),

  runMissionAudit: platformOwnerProcedure
    .input(z.object({ missionId: z.string().min(1).max(80) }))
    .mutation(({ input }) => runMissionSourceAudit(input.missionId)),

  listAgents: platformOwnerProcedure.query(() => {
    const agents = listPrivateSourceBoundAgents();
    return {
      agents: agents.map(agent => ({
        id: agent.id,
        zone: zoneOf(agent.id),
        responsibilities: agent.responsibilities,
        name_ar: agent.name_ar,
        domain: agent.domain,
        enabled: agent.enabled,
        source_tags: agent.source_tags,
        parent_agent: agent.parent_agent ?? null,
        tenant_only: Boolean(agent.tenant_only),
        isolation: agent.isolation ?? "NO_SHARED_MEMORY",
      })),
    };
  }),

  /** Safe live integration/control status for the global platform owner. */
  runtimeStatus: platformOwnerProcedure.query(({ ctx }) => readSafeOwnerRuntimeStatus(ctx.user)),

  tenantPriceAudit: platformOwnerProcedure
    .input(z.void())
    .query(({ ctx }) => readTenantPriceAudit(ctx.user)),

  /** Get evidence health for one agent. */
  agentHealth: platformOwnerProcedure
    .input(z.object({ agentId: z.string().trim().min(1).max(80) }).strict())
    .query(async ({ ctx, input }) => {
      const agent = listPrivateSourceBoundAgents().find(item => item.id === input.agentId);
      if (!agent) return { error: "AGENT_NOT_FOUND" as const };

      // Count only evidence that this agent is permitted to see. Even aggregate
      // counts for other domains or unverified documents are private.
      const count = (await readTenantEvidence(agent, ctx.user)).length;
      return {
        agentId: agent.id,
        name_ar: agent.name_ar,
        domain: agent.domain,
        enabled: agent.enabled,
        source_tags: agent.source_tags,
        pg_sources: count,
        pg_verified: count,
        tenant_scope: count ? "SERVER_VERIFIED_MEMBERSHIP" as const : "FILE_SOURCES_ONLY" as const,
        gates: ["G1_INGESTION", "G2_FRESHNESS", "G3_AUTHORITY", "G4_CONSISTENCY", "G5_PURPOSE_FIT"],
        restrictions: { external_web: "DENY" as const, external_knowledge: "DENY" as const, model_synthesis: "NOT_USED" as const },
      };
    }),
});
