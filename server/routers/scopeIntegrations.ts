import { sql } from "drizzle-orm";
import { z } from "zod";
import { isModuleEnabled, type ModuleCode } from "../../shared/enterprise-modules";
import type { AppScope } from "../../shared/app-scopes.mjs";
import { integrationGrant } from "../_core/integrationGrant";
import { specialistScope } from "../_core/appScope";
import { CONSENT_POLICY_VERSION } from "../_core/legalDataAdmission";
import type { AuthenticatedTenantUser } from "../_core/tenantMembership";
import { admittedEnterpriseProcedure, router } from "../_core/trpc";
import { hasScopeAccess, scopeBinding } from "./scopeSession";
import { requireDb } from "./_helpers";

// A new pair requires its own purpose-limited projection. No wildcard, implicit
// reverse direction, app selector, tenant selector or general SQL endpoint.
type Destination = Exclude<AppScope, "business">;
type Bridge = {
  source: AppScope;
  target: Destination;
  key: string;
  modules: readonly ModuleCode[];
  permissions: readonly string[];
};
const bridges = [
  { source: "farm", target: "ledger", key: "activeFields",
    modules: ["agriculture", "accounting"], permissions: ["agriculture", "accounting"] },
  { source: "ledger", target: "farm", key: "postedEntries",
    modules: ["accounting", "agriculture"], permissions: ["accounting", "agriculture"] },
  { source: "house", target: "sawti", key: "homeAudioSources",
    modules: ["monitoring"], permissions: ["monitoring"] },
  { source: "sawti", target: "house", key: "completedTranscriptions",
    modules: ["monitoring"], permissions: ["monitoring"] },
  { source: "business", target: "office", key: "readyCampaigns",
    modules: ["office_services", "ai_services"], permissions: ["crm", "ai_services", "ai_services_prepare"] },
  { source: "business", target: "ledger", key: "openShipmentInvoices",
    modules: ["accounting", "logistics"], permissions: ["accounting", "fleet"] },
] as const satisfies readonly Bridge[];

type Projection = typeof bridges[number];

// Check the latest event for this policy in the same snapshot as the count.
// In a timestamp tie the higher immutable event ID wins, including revocations.
function consent(userId: number, purpose: "voice_recording" | "voice_external_processing") {
  return sql`(
    SELECT c.status FROM consent_events c
    WHERE c.tenant_id = s.tenant_id AND c.user_id = ${userId}
      AND c.purpose = ${purpose} AND c.policy_version = ${CONSENT_POLICY_VERSION}
    ORDER BY c.created_at DESC, c.id DESC LIMIT 1
  ) = 'GRANTED'`;
}

function projection(bridge: Projection, user: AuthenticatedTenantUser) {
  if (bridge.key === "readyCampaigns") {
    // Count only the caller's prepared drafts. A proposed, pending approval,
    // executed, failed or cancelled action must never be treated as a draft.
    return sql`SELECT COUNT(*)::int AS n FROM ai_business_service_actions x
      WHERE x.tenant_id = s.tenant_id AND x.requested_by = ${user.id}
        AND x.service_id IN ('marketing-campaign', 'email-campaign')
        AND x.action_mode = 'PREPARE' AND x.status = 'READY'
        AND x.execution_policy = 'APPROVAL_GATED_EXTERNAL_EFFECT'
        AND x.approval_required = FALSE`;
  }
  if (bridge.key === "openShipmentInvoices") {
    return sql`SELECT COUNT(*)::int AS n FROM invoices i
      JOIN shipments sh ON sh.tenant_id = i.tenant_id AND sh.id = i.shipmentid
      WHERE i.tenant_id = s.tenant_id AND i.status IN ('sent', 'overdue')
        AND i.paidat IS NULL AND sh.status IN ('invoiced', 'closed')`;
  }
  const target = bridge.target;
  if (target === "ledger") {
    return sql`SELECT COUNT(*)::int AS n FROM farm_fields f
      WHERE f.tenant_id = s.tenant_id AND f.is_active = TRUE`;
  }
  if (target === "farm") {
    // Only approved postings explicitly attached to a field in this tenant.
    return sql`SELECT COUNT(*)::int AS n FROM journal_entries j
      JOIN farm_fields f ON f.tenant_id = j.tenant_id AND j.reference = 'farm:' || f.id::text
      WHERE j.tenant_id = s.tenant_id AND j.status = 'posted'
        AND j.approved_by IS NOT NULL AND j.approved_at IS NOT NULL`;
  }

  // Only recordings owned by the authenticated person and explicitly linked
  // to this purpose. A session ID or a generic camera/audio row is insufficient.
  const state = target === "house"
    ? sql`v.status = 'completed' AND v.external_processing_consent_at IS NOT NULL`
    : sql`v.status = 'uploaded'`;
  return sql`SELECT COUNT(*)::int AS n FROM voice_recordings v
    WHERE v.tenant_id = s.tenant_id AND v.user_id = ${user.id}
      AND v.recording_consent_at IS NOT NULL AND ${state}
      AND EXISTS (
        SELECT 1 FROM storage_objects o
        JOIN media_files m ON m.tenant_id = o.tenant_id AND m.storage_object_id = o.id
        WHERE o.tenant_id = v.tenant_id AND o.storage_key = v.storage_key
          AND o.owner_open_id = ${user.openId} AND m.uploaded_by = ${user.openId}
          AND m.entity_type = 'house' AND m.entity_id = v.id::text AND m.purpose = 'sawti'
      )`;
}

function summaryQuery(bridge: Projection, user: AuthenticatedTenantUser) {
  const { source, target, key } = bridge;
  const grant = integrationGrant(source, target, user);
  const audioGate = target === "house" || target === "sawti"
    ? sql`AND s.voice_enabled = TRUE AND ${consent(user.id, "voice_recording")}
          ${target === "house" ? sql`AND ${consent(user.id, "voice_external_processing")}` : sql``}`
    : sql``;

  return sql`
    SELECT ${key}::text AS metric_key, metric.n FROM (${grant}) AS s
    CROSS JOIN LATERAL (${projection(bridge, user)}) AS metric
    WHERE metric.n > 0 ${audioGate}
  `;
}

export const scopeIntegrationsRouter = router({
  summary: admittedEnterpriseProcedure("integrations", "integrations")
    .input(z.void())
    .query(async ({ ctx }) => {
      ctx.res.setHeader("Cache-Control", "private, no-store");
      const target = specialistScope(ctx.req);
      const access = ctx.enterpriseAccess;
      if (!target || access.tenantId !== ctx.tenantId) return { metrics: [] };
      // Permissions and module codes need not be identical (e.g. fleet vs
      // logistics). Each direction keeps its own RBAC and pair of grants.
      const allowed = bridges.filter(b => b.target === target &&
        b.modules.every(module => isModuleEnabled(access.enabledModules, module)) &&
        b.permissions.every(permission => access.permissions.includes(permission)));
      if (!allowed.length || !await hasScopeAccess(target, ctx.user, ctx.tenantId)) return { metrics: [] };
      const db = await requireDb();
      const { rows } = await db.execute(sql.join(
        allowed.map(b => summaryQuery(b, ctx.user)), sql` UNION ALL `,
      ));
      // Preserve a stable display order and discard ambiguous or invalid rows.
      const metrics = allowed.flatMap(({ key }) => {
        const matches = rows.filter(row => row.metric_key === key);
        const count = matches[0]?.n;
        return matches.length === 1 && typeof count === "number" && Number.isSafeInteger(count) && count > 0
          ? [{ key, count }] : [];
      });
      if (!metrics.length) return { metrics: [] };
      return { binding: scopeBinding(target, ctx.user, ctx.tenantId), metrics };
    }),
});
