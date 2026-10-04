import { randomUUID } from "node:crypto";
import { TRPCError } from "@trpc/server";
import { sql } from "drizzle-orm";
import { z } from "zod";

import { admittedEnterpriseProcedure, router } from "../_core/trpc";
import { requireDb } from "./_helpers";

const alertsProcedure = admittedEnterpriseProcedure("alerts", "alerts");

const managedTypes = [
  "DEVICE_OFFLINE",
  "CAMERA_OFFLINE",
  "LOW_STOCK",
  "TASK_OVERDUE",
  "ATTENDANCE_ISSUE",
  "SITE_SCAN_INCOMPLETE",
] as const;

type AlertType = (typeof managedTypes)[number];
type Severity = "CRITICAL" | "HIGH" | "MEDIUM" | "LOW";

type Candidate = {
  key: string;
  type: AlertType;
  severity: Severity;
  branchId: number | null;
  title: string;
  detail: string;
  sourceType: string;
  sourceRef: string | null;
  metadata: Record<string, unknown>;
};

async function audit(
  tenantId: string,
  actorId: number,
  action: string,
  subjectRef: string,
  detail: Record<string, unknown>
) {
  const db = await requireDb();
  await db.execute(sql`
    INSERT INTO business_onboarding_audit_log
      (tenant_id, action, actor_id, correlation_id, subject_type, subject_ref, detail)
    VALUES
      (${tenantId}, ${action}, ${actorId}, ${randomUUID()},
       'operational_alert', ${subjectRef}, ${JSON.stringify(detail)}::jsonb)
  `);
}

async function collectCandidates(tenantId: string): Promise<Candidate[]> {
  const db = await requireDb();
  const candidates: Candidate[] = [];

  const devices = await db.execute(sql`
    SELECT d.id::text, d.name, d.device_type, d.branch_id, b.name AS site_name,
           d.last_seen_at
    FROM tenant_devices d
    JOIN branches b ON b.tenant_id=d.tenant_id AND b.id=d.branch_id
    WHERE d.tenant_id=${tenantId}
      AND d.archived_at IS NULL
      AND d.last_seen_at IS NOT NULL
      AND d.last_seen_at < now() - interval '5 minutes'
      AND b.is_active=true
  `);
  for (const row of devices.rows as Array<Record<string, unknown>>) {
    const camera = ["IP_CAMERA", "ANALOG_CAMERA"].includes(
      String(row.device_type)
    );
    const type: AlertType = camera ? "CAMERA_OFFLINE" : "DEVICE_OFFLINE";
    const id = String(row.id);
    candidates.push({
      key: `${camera ? "camera" : "device"}:${id}`,
      type,
      severity: camera ? "HIGH" : "MEDIUM",
      branchId: Number(row.branch_id),
      title: camera
        ? `كاميرا متوقفة: ${String(row.name)}`
        : `جهاز غير متصل: ${String(row.name)}`,
      detail: `آخر اتصال مسجل أقدم من 5 دقائق في ${String(row.site_name)}.`,
      sourceType: "tenant_devices",
      sourceRef: id,
      metadata: {
        deviceType: String(row.device_type),
        lastSeenAt: row.last_seen_at,
      },
    });
  }

  const stock = await db.execute(sql`
    SELECT i.id, i.name, i.sku, i.quantity::text,
           greatest(i.min_quantity, i.reorder_point)::text AS threshold,
           coalesce(i.branch_id, w.branch_id) AS branch_id
    FROM inventory_items i
    LEFT JOIN warehouses w
      ON w.tenant_id=i.tenant_id AND w.id=i.warehouse_id
    WHERE i.tenant_id=${tenantId}
      AND i.is_active=true
      AND greatest(i.min_quantity, i.reorder_point) > 0
      AND i.quantity <= greatest(i.min_quantity, i.reorder_point)
  `);
  for (const row of stock.rows as Array<Record<string, unknown>>) {
    const qty = Number(row.quantity ?? 0);
    const threshold = Number(row.threshold ?? 0);
    const id = Number(row.id);
    candidates.push({
      key: `stock:${id}`,
      type: "LOW_STOCK",
      severity: qty <= 0 ? "CRITICAL" : "HIGH",
      branchId: row.branch_id == null ? null : Number(row.branch_id),
      title: `مخزون منخفض: ${String(row.name)}`,
      detail: `الرصيد الحالي ${qty} وحد إعادة الطلب ${threshold}.`,
      sourceType: "inventory_items",
      sourceRef: String(id),
      metadata: { sku: row.sku, quantity: qty, threshold },
    });
  }

  const tasks = await db.execute(sql`
    SELECT id, title, due_date, priority
    FROM project_tasks
    WHERE tenant_id=${tenantId}
      AND due_date IS NOT NULL
      AND due_date < (now() AT TIME ZONE 'Asia/Riyadh')::date
      AND lower(status) NOT IN ('done','completed','cancelled','canceled')
  `);
  for (const row of tasks.rows as Array<Record<string, unknown>>) {
    const id = Number(row.id);
    candidates.push({
      key: `task:${id}`,
      type: "TASK_OVERDUE",
      severity:
        String(row.priority).toLowerCase() === "high" ? "HIGH" : "MEDIUM",
      branchId: null,
      title: `مهمة متأخرة: ${String(row.title)}`,
      detail: `تاريخ الاستحقاق ${String(row.due_date)} وقد تجاوزه الوقت الحالي.`,
      sourceType: "project_tasks",
      sourceRef: String(id),
      metadata: { dueDate: row.due_date, priority: row.priority },
    });
  }

  const attendance = await db.execute(sql`
    SELECT a.id, a.employee_id, a.status, a.date, e.name, e.branch_id
    FROM attendance_records a
    JOIN employees e
      ON e.tenant_id=a.tenant_id AND e.id=a.employee_id
    WHERE a.tenant_id=${tenantId}
      AND a.date=(now() AT TIME ZONE 'Asia/Riyadh')::date
      AND lower(a.status)='late'
  `);
  for (const row of attendance.rows as Array<Record<string, unknown>>) {
    const id = Number(row.id);
    candidates.push({
      key: `attendance:${id}`,
      type: "ATTENDANCE_ISSUE",
      severity: "MEDIUM",
      branchId: row.branch_id == null ? null : Number(row.branch_id),
      title: `ملاحظة حضور: ${String(row.name)}`,
      detail: "سجل الحضور لليوم مصنف متأخرًا.",
      sourceType: "attendance_records",
      sourceRef: String(id),
      metadata: {
        employeeId: row.employee_id,
        status: row.status,
        date: row.date,
      },
    });
  }

  const scans = await db.execute(sql`
    SELECT session_id::text, title, branch_id, completion_percent::text, status
    FROM smart_capture_sessions
    WHERE tenant_id=${tenantId}
      AND status <> 'COMPLETED'
      AND completion_percent < 100
  `);
  for (const row of scans.rows as Array<Record<string, unknown>>) {
    const id = String(row.session_id);
    const percent = Number(row.completion_percent ?? 0);
    candidates.push({
      key: `scan:${id}`,
      type: "SITE_SCAN_INCOMPLETE",
      severity: "LOW",
      branchId: row.branch_id == null ? null : Number(row.branch_id),
      title: `مسح موقع غير مكتمل: ${String(row.title)}`,
      detail: `نسبة اكتمال المسح الحالية ${Math.round(percent)}%.`,
      sourceType: "smart_capture_sessions",
      sourceRef: id,
      metadata: { completionPercent: percent, status: row.status },
    });
  }

  return candidates;
}

export async function reconcileOperationalAlerts(tenantId: string) {
  const db = await requireDb();
  const candidates = await collectCandidates(tenantId);
  const active = new Set(candidates.map(item => item.key));

  for (const item of candidates) {
    await db.execute(sql`
      INSERT INTO tenant_operational_alerts
        (alert_id, tenant_id, branch_id, alert_type, severity, state, dedupe_key,
         title, detail, source_type, source_ref, metadata, observed_at,
         first_seen_at, last_seen_at)
      VALUES
        (${randomUUID()}, ${tenantId}, ${item.branchId}, ${item.type},
         ${item.severity}, 'OPEN', ${item.key}, ${item.title}, ${item.detail},
         ${item.sourceType}, ${item.sourceRef}, ${JSON.stringify(item.metadata)}::jsonb,
         now(), now(), now())
      ON CONFLICT (tenant_id, dedupe_key) DO UPDATE SET
        branch_id=EXCLUDED.branch_id,
        severity=EXCLUDED.severity,
        title=EXCLUDED.title,
        detail=EXCLUDED.detail,
        metadata=EXCLUDED.metadata,
        observed_at=now(),
        last_seen_at=now(),
        state=CASE
          WHEN tenant_operational_alerts.state='RESOLVED' THEN 'OPEN'
          ELSE tenant_operational_alerts.state
        END,
        resolved_by=CASE
          WHEN tenant_operational_alerts.state='RESOLVED' THEN NULL
          ELSE tenant_operational_alerts.resolved_by
        END,
        resolved_at=CASE
          WHEN tenant_operational_alerts.state='RESOLVED' THEN NULL
          ELSE tenant_operational_alerts.resolved_at
        END,
        updated_at=now()
    `);
  }

  const existing = await db.execute(sql`
    SELECT alert_id::text, dedupe_key
    FROM tenant_operational_alerts
    WHERE tenant_id=${tenantId}
      AND alert_type IN (
        'DEVICE_OFFLINE',
        'CAMERA_OFFLINE',
        'LOW_STOCK',
        'TASK_OVERDUE',
        'ATTENDANCE_ISSUE',
        'SITE_SCAN_INCOMPLETE'
      )
      AND state <> 'RESOLVED'
  `);
  let autoResolved = 0;
  for (const row of existing.rows as Array<{
    alert_id: string;
    dedupe_key: string;
  }>) {
    if (active.has(row.dedupe_key)) continue;
    const result = await db.execute(sql`
      UPDATE tenant_operational_alerts
      SET state='RESOLVED', resolved_by=NULL, resolved_at=now(), updated_at=now()
      WHERE tenant_id=${tenantId}
        AND alert_id=${row.alert_id}::uuid
        AND state <> 'RESOLVED'
      RETURNING alert_id
    `);
    if (result.rows.length) autoResolved += 1;
  }

  return { observed: candidates.length, autoResolved };
}

const stateSchema = z.enum(["OPEN", "ACKNOWLEDGED", "RESOLVED"]);

export const operationalAlertsRouter = router({
  list: alertsProcedure
    .input(
      z.object({
        state: stateSchema.optional(),
        limit: z.number().int().min(1).max(200).default(100),
      })
    )
    .query(async ({ ctx, input }) => {
      const db = await requireDb();
      const result = await db.execute(sql`
        SELECT a.alert_id AS "alertId", a.branch_id AS "branchId", b.name AS "siteName",
               a.alert_type AS "alertType", a.severity, a.state, a.title, a.detail,
               a.source_type AS "sourceType", a.source_ref AS "sourceRef",
               a.metadata, a.first_seen_at AS "firstSeenAt",
               a.last_seen_at AS "lastSeenAt", a.acknowledged_at AS "acknowledgedAt",
               a.resolved_at AS "resolvedAt"
        FROM tenant_operational_alerts a
        LEFT JOIN branches b
          ON b.tenant_id=a.tenant_id AND b.id=a.branch_id
        WHERE a.tenant_id=${ctx.tenantId}
          AND (${input.state ?? null}::text IS NULL OR a.state=${input.state ?? null})
        ORDER BY
          CASE a.state WHEN 'OPEN' THEN 1 WHEN 'ACKNOWLEDGED' THEN 2 ELSE 3 END,
          CASE a.severity WHEN 'CRITICAL' THEN 1 WHEN 'HIGH' THEN 2 WHEN 'MEDIUM' THEN 3 ELSE 4 END,
          a.last_seen_at DESC
        LIMIT ${input.limit}
      `);
      return result.rows;
    }),

  reconcile: alertsProcedure.mutation(async ({ ctx }) =>
    reconcileOperationalAlerts(ctx.tenantId)
  ),

  acknowledge: alertsProcedure
    .input(z.object({ alertId: z.string().uuid() }))
    .mutation(async ({ ctx, input }) => {
      const db = await requireDb();
      const result = await db.execute(sql`
        UPDATE tenant_operational_alerts
        SET state='ACKNOWLEDGED', acknowledged_by=${ctx.user.id},
            acknowledged_at=now(), updated_at=now()
        WHERE tenant_id=${ctx.tenantId}
          AND alert_id=${input.alertId}::uuid
          AND state='OPEN'
        RETURNING alert_id
      `);
      if (!result.rows.length)
        throw new TRPCError({ code: "NOT_FOUND", message: "ALERT_NOT_OPEN" });
      await audit(
        ctx.tenantId,
        ctx.user.id,
        "ALERT_ACKNOWLEDGED",
        input.alertId,
        {}
      );
      return { success: true };
    }),

  resolve: alertsProcedure
    .input(z.object({ alertId: z.string().uuid() }))
    .mutation(async ({ ctx, input }) => {
      const db = await requireDb();
      const result = await db.execute(sql`
        UPDATE tenant_operational_alerts
        SET state='RESOLVED', resolved_by=${ctx.user.id},
            resolved_at=now(), updated_at=now()
        WHERE tenant_id=${ctx.tenantId}
          AND alert_id=${input.alertId}::uuid
          AND state <> 'RESOLVED'
        RETURNING alert_id
      `);
      if (!result.rows.length)
        throw new TRPCError({ code: "NOT_FOUND", message: "ALERT_NOT_ACTIVE" });
      await audit(
        ctx.tenantId,
        ctx.user.id,
        "ALERT_RESOLVED",
        input.alertId,
        {}
      );
      return { success: true };
    }),
});
