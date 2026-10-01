import { sql } from "drizzle-orm";
import type { ModuleCode } from "../../shared/enterprise-modules";
import { SECTOR_TEMPLATE_REGISTRY } from "../sectorTemplates/registry";
import { getDb } from "../db";

type Database = NonNullable<Awaited<ReturnType<typeof getDb>>>;
export function scopedActivityModules(enabled: readonly ModuleCode[], templateId: string | null, composition: Record<string, unknown> = {}): ModuleCode[] {
  const template = SECTOR_TEMPLATE_REGISTRY.find(item => item.id === templateId);
  if (!template) return [...enabled];
  const relevant = new Set<ModuleCode>(["dashboard", "documents", "settings", "admin", ...template.modules]);
  if (composition.hrEnabled === true) relevant.add("hr");
  if (composition.posEnabled === true) relevant.add("retail");
  if (composition.deliveryEnabled === true || composition.fleetEnabled === true) relevant.add("logistics");
  return enabled.filter(module => relevant.has(module));
}
export async function tenantActivity(db: Database, tenantId: string, enabled: readonly ModuleCode[]) {
  const result = await db.execute(sql`SELECT template_id, composition FROM tenant_sector_template_configs WHERE tenant_id = ${tenantId} AND archived_at IS NULL LIMIT 1`);
  const row = result.rows[0] as { template_id?: string; composition?: Record<string, unknown> } | undefined;
  const templateId = row?.template_id ?? null;
  return { activityTemplate: templateId, enabledModules: scopedActivityModules(enabled, templateId, row?.composition ?? {}), activityLabel: SECTOR_TEMPLATE_REGISTRY.find(item => item.id === templateId)?.labelAr ?? null };
}
