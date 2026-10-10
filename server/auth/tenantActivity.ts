import { sql } from "drizzle-orm";
import type { ModuleCode } from "../../shared/enterprise-modules";
import { getDb } from "../db";

type Database = NonNullable<Awaited<ReturnType<typeof getDb>>>;

/**
 * Business classification is an internal onboarding hint only.
 * Once HRB has produced the tenant's explicit enabledModules, those feature flags
 * are the authoritative customer-service surface. A hidden classification must
 * never silently remove an explicitly enabled service or add an unenabled one.
 */
export function scopedActivityModules(
  enabled: readonly ModuleCode[],
  _templateId: string | null,
  _composition: Record<string, unknown> = {},
): ModuleCode[] {
  return [...enabled];
}

export async function tenantActivity(db: Database, tenantId: string, enabled: readonly ModuleCode[]) {
  const result = await db.execute(sql`
    SELECT template_id, composition
    FROM tenant_sector_template_configs
    WHERE tenant_id = ${tenantId} AND archived_at IS NULL
    LIMIT 1
  `);
  const row = result.rows[0] as { template_id?: string; composition?: Record<string, unknown> } | undefined;
  const templateId = row?.template_id ?? null;

  return {
    activityTemplate: templateId,
    enabledModules: scopedActivityModules(enabled, templateId, row?.composition ?? {}),
    activityLabel: null,
  };
}
