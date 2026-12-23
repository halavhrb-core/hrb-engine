import { sql } from "drizzle-orm";
import { z } from "zod";
import { isModuleEnabled } from "../../shared/enterprise-modules";
import { integrationGrant } from "../_core/integrationGrant";
import { specialistScope } from "../_core/appScope";
import { CONSENT_POLICY_VERSION } from "../_core/legalDataAdmission";
import type { AuthenticatedTenantUser } from "../_core/tenantMembership";
import { admittedEnterpriseProcedure, router } from "../_core/trpc";
import { hasScopeAccess, scopeBinding } from "./scopeSession";
import { requireDb } from "./_helpers";

// A new pair requires its own purpose-limited projection. No wildcard, implicit
// reverse direction, app selector, tenant selector or general SQL endpoint.
const bridges = {
  ledger: { source: "farm", key: "activeFields", modules: ["agriculture", "accounting"] },
  farm: { source: "ledger", key: "postedEntries", modules: ["accounting", "agriculture"] },
  sawti: { source: "house", key: "homeAudioSources", modules: ["monitoring"] },
  house: { source: "sawti", key: "completedTranscriptions", modules: ["monitoring"] },
} as const;

type Destination = keyof typeof bridges;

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

function projection(target: Destination, user: AuthenticatedTenantUser) {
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

function summaryQuery(target: Destination, user: AuthenticatedTenantUser) {
  const grant = integrationGrant(bridges[target].source, target, user);
  const audioGate = target === "house" || target === "sawti"
    ? sql`AND s.voice_enabled = TRUE AND ${consent(user.id, "voice_recording")}
          ${target === "house" ? sql`AND ${consent(user.id, "voice_external_processing")}` : sql``}`
    : sql``;

  return sql`
    SELECT metric.n FROM (${grant}) AS s
    CROSS JOIN LATERAL (${projection(target, user)}) AS metric
    WHERE metric.n > 0 ${audioGate}
  `;
}

export const scopeIntegrationsRouter = router({
  summary: admittedEnterpriseProcedure("integrations", "integrations")
    .input(z.void())
    .query(async ({ ctx }) => {
      ctx.res.setHeader("Cache-Control", "private, no-store");
      const target = specialistScope(ctx.req);
      if (!target || target === "office") return { metrics: [] };
      const bridge = bridges[target];
      const access = ctx.enterpriseAccess;
      if (access.tenantId !== ctx.tenantId || !bridge.modules.every(module =>
        isModuleEnabled(access.enabledModules, module) && access.permissions.includes(module)
      )) return { metrics: [] };

      if (!await hasScopeAccess(target, ctx.user, ctx.tenantId)) return { metrics: [] };
      const db = await requireDb();
      const { rows } = await db.execute(summaryQuery(target, ctx.user));
      const count = rows[0]?.n;
      if (typeof count !== "number" || !Number.isSafeInteger(count) || count <= 0) {
        return { metrics: [] };
      }
      return { binding: scopeBinding(target, ctx.user, ctx.tenantId), metrics: [{ key: bridge.key, count }] };
    }),
});
