import { sql } from "drizzle-orm";
import { requireDb } from "../routers/_helpers";
import type { EnterpriseAccessContext } from "../auth/enterpriseAccess";
export type OperationMetric = {
  key: string;
  label: string;
  path: string;
  value: number | null;
  state: "READY" | "EMPTY" | "UNAVAILABLE";
  source: string;
};
export async function operationsSnapshot(access: EnterpriseAccessContext) {
  const db = await requireDb();
  const tenantId = access.tenantId;
  const can = (module: string, permission = module) =>
    access.enabledModules.includes(module as never) &&
    access.permissions.includes(permission);
  const metrics: OperationMetric[] = [];
  const add = async (
    key: string,
    label: string,
    path: string,
    source: string,
    query: ReturnType<typeof sql>
  ) => {
    try {
      const r = await db.execute(query);
      const value = Number(r.rows[0]?.count);
      if (!Number.isFinite(value)) throw new Error("INVALID_COUNT");
      metrics.push({
        key,
        label,
        path,
        value,
        state: value === 0 ? "EMPTY" : "READY",
        source,
      });
    } catch {
      metrics.push({
        key,
        label,
        path,
        value: null,
        state: "UNAVAILABLE",
        source,
      });
    }
  };
  if (can("locations"))
    await add(
      "sites",
      "المواقع",
      "/locations/branches",
      "branches",
      sql`SELECT count(*)::int count FROM branches WHERE tenant_id=${tenantId} AND is_active=true`
    );
  if (can("inventory")) {
    await add(
      "products",
      "الأصناف",
      "/inventory/items",
      "inventory_items",
      sql`SELECT count(*)::int count FROM inventory_items WHERE tenant_id=${tenantId} AND is_active=true`
    );
    await add(
      "lowStock",
      "أصناف بلغت حد إعادة الطلب",
      "/inventory/items",
      "inventory_items",
      sql`SELECT count(*)::int count FROM inventory_items WHERE tenant_id=${tenantId} AND is_active=true AND quantity<=greatest(min_quantity,reorder_point)`
    );
    await add(
      "movementsToday",
      "حركات المخزون اليوم",
      "/inventory/movements",
      "inventory_movements",
      sql`SELECT count(*)::int count FROM inventory_movements WHERE tenant_id=${tenantId} AND created_at >= ((now() AT TIME ZONE 'Asia/Riyadh')::date::timestamp AT TIME ZONE 'Asia/Riyadh')`
    );
  }
  if (can("hr")) {
    await add(
      "employees",
      "الموظفون",
      "/hr/employees",
      "employees",
      sql`SELECT count(*)::int count FROM employees WHERE tenant_id=${tenantId} AND status='active'`
    );
    await add(
      "presentNow",
      "حضور مسجل دون انصراف اليوم",
      "/hr/attendance",
      "attendance_records",
      sql`SELECT count(DISTINCT employee_id)::int count FROM attendance_records WHERE tenant_id=${tenantId} AND date=(now() AT TIME ZONE 'Asia/Riyadh')::date AND check_in IS NOT NULL AND check_out IS NULL AND status IN ('present','late')`
    );
  }
  if (can("monitoring")) {
    await add(
      "devices",
      "الأجهزة المسجلة",
      "/monitoring/cameras",
      "tenant_devices",
      sql`SELECT count(*)::int count FROM tenant_devices WHERE tenant_id=${tenantId} AND archived_at IS NULL`
    );
    await add(
      "unverifiedDevices",
      "أجهزة تحتاج تحقق اتصال",
      "/monitoring/cameras",
      "tenant_devices",
      sql`SELECT count(*)::int count FROM tenant_devices WHERE tenant_id=${tenantId} AND archived_at IS NULL AND (last_seen_at IS NULL OR last_seen_at<now()-interval '5 minutes' OR verified_status='UNKNOWN')`
    );
  }
  if (can("alerts"))
    await add(
      "alerts",
      "تنبيهات تحتاج الانتباه",
      "/alerts",
      "tenant_devices + inventory_items + project_tasks + attendance_records + smart_capture_sessions",
      sql`
        SELECT (
          (SELECT count(*) FROM tenant_devices
           WHERE tenant_id=${tenantId} AND archived_at IS NULL
             AND last_seen_at IS NOT NULL
             AND last_seen_at < now()-interval '5 minutes')
          +
          (SELECT count(*) FROM inventory_items
           WHERE tenant_id=${tenantId} AND is_active=true
             AND greatest(min_quantity,reorder_point)>0
             AND quantity<=greatest(min_quantity,reorder_point))
          +
          (SELECT count(*) FROM project_tasks
           WHERE tenant_id=${tenantId} AND due_date IS NOT NULL
             AND due_date < (now() AT TIME ZONE 'Asia/Riyadh')::date
             AND lower(status) NOT IN ('done','completed','cancelled','canceled'))
          +
          (SELECT count(*) FROM attendance_records
           WHERE tenant_id=${tenantId}
             AND date=(now() AT TIME ZONE 'Asia/Riyadh')::date
             AND lower(status)='late')
          +
          (SELECT count(*) FROM smart_capture_sessions
           WHERE tenant_id=${tenantId}
             AND status<>'COMPLETED' AND completion_percent<100)
        )::int AS count
      `
    );
  if (can("accounting"))
    await add(
      "invoices",
      "الفواتير المسجلة",
      "/accounting/invoices",
      "invoices",
      sql`SELECT count(*)::int count FROM invoices WHERE tenant_id=${tenantId}`
    );
  return {
    tenantId,
    organizationId: tenantId,
    metrics,
    refreshedAt: new Date().toISOString(),
    timezone: "Asia/Riyadh",
  };
}
