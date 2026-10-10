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
import { z } from "zod";
import { missionCatalog, runMissionSourceAudit } from "../_core/agentMissions";
import { sql } from "drizzle-orm";
import { platformOwnerProcedure, router } from "../_core/trpc";
import { getDb } from "../db";
import { answerFromPrivateSources, listPrivateSourceBoundAgents, routePrivateAgent } from "../_core/sourceBoundAgents";

function ownerVerifiedTenantId(user: unknown): string | null {
  const value = String((user as { tenantId?: string | null } | null)?.tenantId ?? "").trim();
  if (!value || value === "1" || value.toLowerCase() === "default") return null;
  return /^[a-z0-9][a-z0-9_-]{2,63}$/i.test(value) ? value : null;
}

async function readSafeOwnerRuntimeStatus() {
  const db = await getDb();
  let microsoftLogin = {
    provider_enabled: false,
    allow_personal_accounts: false,
    allow_org_accounts: false,
    observed: false,
  };

  if (db) {
    try {
      const ms = await db.execute(sql`
        SELECT is_enabled, allow_personal_accounts, allow_org_accounts
        FROM oauth_providers
        WHERE provider = 'microsoft'
        ORDER BY updated_at DESC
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
  coordinatorStatus: platformOwnerProcedure.query(() => readCoordinatorStatus(listPrivateSourceBoundAgents())),
  /** Ask a source-grounded platform-owner agent a question. */
  ask: platformOwnerProcedure
    .input(z.object({
      question: z.string().trim().min(1).max(2000),
      agentId: z.string().trim().min(1).max(80).optional(),
    }))
    .mutation(async ({ ctx, input }) => {
      const tenantId = ownerVerifiedTenantId(ctx.user);

      try {
        const result = answerFromPrivateSources(input.question, input.agentId);
        const runtimeStatus = await readSafeOwnerRuntimeStatus();

        // Canonical file evidence is always available to the platform owner.
        // Tenant PostgreSQL evidence is read only when the authenticated session
        // already carries a server-verified tenant membership.
        const db = await getDb();
        if (db && tenantId) {
          const agent = input.agentId
            ? listPrivateSourceBoundAgents().find(item => item.id === input.agentId)
            : routePrivateAgent(input.question);

          if (agent) {
            const pgSources = await db.execute(sql`
              SELECT sr.source_id, sr.classification, sr.purpose, sr.tags, sr.status,
                     sv.version, sv.sha256, sv.storage_path
              FROM source_registry sr
              JOIN source_versions sv ON sr.source_id = sv.source_id
                   AND sr.tenant_id = sv.tenant_id
                   AND sr.current_version = sv.version
              WHERE sr.tenant_id = ${tenantId}
                AND sr.status = 'VERIFIED'
                AND (sr.expires_at IS NULL OR sr.expires_at > ${Date.now()})
              ORDER BY sr.created_at DESC
            `);

            const pgEvidence = ((pgSources.rows ?? []) as any[])
              .filter(row => {
                let sourceTags: string[] = [];
                try {
                  sourceTags = Array.isArray(row.tags) ? row.tags : JSON.parse(String(row.tags || "[]"));
                } catch {
                  sourceTags = [];
                }
                return agent.source_tags.some(tag => sourceTags.includes(tag));
              })
              .map(row => ({
                source_id: row.source_id,
                source_type: row.classification,
                version: row.version,
                sha256: row.sha256,
                status: "VERIFIED" as const,
                storage: "postgresql" as const,
              }));

            if (pgEvidence.length > 0) {
              const tenantOnly = Boolean(agent.tenant_only);
              return {
                ...result,
                status: "ANSWERABLE" as const,
                answer: tenantOnly
                  ? `تم العثور على ${pgEvidence.length} مصدر/مصادر منشأة متحققة ومطابقة للغرض. يعرض وكيل سياق المنشأة الأدلة فقط ضمن عضوية المستأجر المثبتة، ولا يستخدم ملفات عامة أو ذاكرة وكيل آخر.`
                  : result.answer,
                pg_evidence: pgEvidence,
                evidence_count: result.evidence.length + pgEvidence.length,
                tenant_scope: "SERVER_VERIFIED_MEMBERSHIP" as const,
                runtime_status: runtimeStatus,
              };
            }
          }
        }

        return {
          ...result,
          pg_evidence: [],
          evidence_count: result.evidence.length,
          tenant_scope: tenantId ? "SERVER_VERIFIED_MEMBERSHIP" as const : "FILE_SOURCES_ONLY" as const,
          runtime_status: runtimeStatus,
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
            tenant_scope: tenantId ? "SERVER_VERIFIED_MEMBERSHIP" as const : "FILE_SOURCES_ONLY" as const,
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
            tenant_scope: tenantId ? "SERVER_VERIFIED_MEMBERSHIP" as const : "FILE_SOURCES_ONLY" as const,
            restrictions: { external_web: "DENY" as const, external_knowledge: "DENY" as const, model_synthesis: "NOT_USED" as const },
          };
        }
        throw error;
      }
    }),

  /** List all private owner agents for the platform owner only. */
  missions: platformOwnerProcedure.query(() => ({ missions: missionCatalog() })),

  runMissionAudit: platformOwnerProcedure
    .input(z.object({ missionId: z.string().min(1).max(80) }))
    .mutation(({ input }) => runMissionSourceAudit(input.missionId)),

  listAgents: platformOwnerProcedure.query(() => {
    const agents = listPrivateSourceBoundAgents();
    return {
      agents: agents.map(agent => ({
        id: agent.id,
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
  runtimeStatus: platformOwnerProcedure.query(async () => readSafeOwnerRuntimeStatus()),

  /** Get evidence health for one agent. */
  agentHealth: platformOwnerProcedure
    .input(z.object({ agentId: z.string().trim().min(1).max(80) }))
    .query(async ({ ctx, input }) => {
      const tenantId = ownerVerifiedTenantId(ctx.user);
      const agents = listPrivateSourceBoundAgents();
      const agent = agents.find(item => item.id === input.agentId);
      if (!agent) return { error: "AGENT_NOT_FOUND" as const };

      const db = await getDb();
      let pgSourceCount = 0;
      let pgVerifiedCount = 0;
      if (db && tenantId) {
        const pgResult = await db.execute(sql`
          SELECT status, COUNT(*)::int AS count
          FROM source_registry
          WHERE tenant_id = ${tenantId}
          GROUP BY status
        `);
        for (const row of (pgResult.rows ?? []) as any[]) {
          const count = Number(row.count ?? 0);
          pgSourceCount += count;
          if (row.status === "VERIFIED") pgVerifiedCount += count;
        }
      }

      return {
        agentId: agent.id,
        name_ar: agent.name_ar,
        domain: agent.domain,
        enabled: agent.enabled,
        source_tags: agent.source_tags,
        pg_sources: pgSourceCount,
        pg_verified: pgVerifiedCount,
        tenant_scope: tenantId ? "SERVER_VERIFIED_MEMBERSHIP" as const : "FILE_SOURCES_ONLY" as const,
        gates: ["G1_INGESTION", "G2_FRESHNESS", "G3_AUTHORITY", "G4_CONSISTENCY", "G5_PURPOSE_FIT"],
        restrictions: { external_web: "DENY" as const, external_knowledge: "DENY" as const, model_synthesis: "NOT_USED" as const },
      };
    }),
});
