import { TRPCError } from "@trpc/server";
import { sql } from "drizzle-orm";
import { z } from "zod";
import { admittedEnterpriseProcedure } from "../_core/trpc";
import { requireDb } from "./_helpers";
import { accountingBaselineRouter } from "./accountingBaseline";
import {
  canReadReport, reportDates, REPORT_KINDS, REPORT_PERIODS, type PeriodReport,
} from "../../shared/period-report";

// scope partitions the browser query cache. It never selects a database tenant.
export const periodReport = admittedEnterpriseProcedure("reports", "reports")
  .input(z.object({
    scope: z.string().min(1).max(64),
    period: z.enum(REPORT_PERIODS),
    kind: z.enum(REPORT_KINDS),
  }).strict())
  .query(async ({ ctx, input }): Promise<PeriodReport> => {
    const { kind, period } = input;
    const { tenantId, enterpriseAccess } = ctx;
    if (tenantId !== input.scope || enterpriseAccess.tenantId !== tenantId
      || !canReadReport(kind, enterpriseAccess.enabledModules, enterpriseAccess.permissions)) {
      throw new TRPCError({ code: "FORBIDDEN", message: "هذا التقرير غير متاح للحساب الحالي" });
    }

    const now = new Date();
    const { dateFrom, dateTo } = reportDates(period, now);
    const generatedAt = now.toISOString();
    const header = { tenantId, period, kind, dateFrom, dateTo, generatedAt };
    const invalid = () => new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "تعذر التحقق من نتائج التقرير" });
    if (kind === "financial") {
      const ledger = await accountingBaselineRouter.createCaller(ctx).incomeStatement({ dateFrom, dateTo });
      if (ledger.dateFrom !== dateFrom || ledger.dateTo !== dateTo
        || ![ledger.revenue, ledger.expenses, ledger.netProfit].every(Number.isFinite)
        || Math.abs(ledger.revenue - ledger.expenses - ledger.netProfit) > 0.01) throw invalid();
      const money = (amount: number) => Number(amount.toFixed(2));
      return { ...header, metrics: ledger.lines.length ? [
        { label: "الإيرادات المرحلة (ر.س)", value: money(ledger.revenue) },
        { label: "المصروفات المرحلة (ر.س)", value: money(ledger.expenses) },
        { label: "النتيجة الأولية (ر.س)", value: money(ledger.netProfit) },
      ] : [] };
    }

    // Each aggregate covers the full interval in one query, not a truncated
    // page of client-side records. Nothing here returns row-level identities.
    const db = await requireDb();
    const start = sql`(${dateFrom}::date::timestamp AT TIME ZONE 'Asia/Riyadh')`;
    const end = sql`${generatedAt}::timestamptz`;
    const queries = {
      operational: {
        statement: sql`SELECT count(*) AS total,
          count(*) FILTER (WHERE state='OPEN') AS open,
          count(*) FILTER (WHERE state='ACKNOWLEDGED') AS acknowledged,
          count(*) FILTER (WHERE state='RESOLVED') AS resolved
          FROM tenant_operational_alerts WHERE tenant_id=${tenantId}
          AND first_seen_at >= ${start} AND first_seen_at < ${end}`,
        labels: { total: "التنبيهات المسجلة", open: "مفتوحة", acknowledged: "أُقرّ استلامها", resolved: "محلولة" },
      },
      hr: {
        statement: sql`SELECT count(*) AS total,
          count(*) FILTER (WHERE status='present') AS present,
          count(*) FILTER (WHERE status='late') AS late,
          count(*) FILTER (WHERE status='absent') AS absent,
          count(*) FILTER (WHERE status='leave') AS on_leave
          FROM attendance_records WHERE tenant_id=${tenantId}
          AND date >= ${dateFrom}::date AND date <= ${dateTo}::date`,
        labels: { total: "سجلات الدوام", present: "حضور منتظم", late: "تأخر", absent: "غياب", on_leave: "إجازة" },
      },
      inventory: {
        statement: sql`SELECT count(*) AS total, count(DISTINCT item_id) AS items,
          count(*) FILTER (WHERE movement_type='purchase') AS purchases,
          count(*) FILTER (WHERE movement_type='sale') AS sales,
          count(*) FILTER (WHERE movement_type='return') AS returns
          FROM inventory_movements WHERE tenant_id=${tenantId}
          AND created_at >= ${start} AND created_at < ${end}`,
        labels: { total: "جميع الحركات", items: "أصناف تحركت", purchases: "حركات شراء", sales: "حركات بيع", returns: "حركات إرجاع" },
      },
      logistics: {
        statement: sql`SELECT count(*) AS total,
          count(*) FILTER (WHERE status='in_transit') AS transit,
          count(*) FILTER (WHERE status IN ('delivered','pod_confirmed','invoiced','closed')) AS delivered,
          count(*) FILTER (WHERE status='cancelled') AS cancelled,
          count(*) FILTER (WHERE status='returned') AS returned
          FROM shipments WHERE tenant_id=${tenantId}
          AND createdat >= ${start} AND createdat < ${end}`,
        labels: { total: "جميع الشحنات", transit: "قيد النقل", delivered: "وصلت إلى التسليم", cancelled: "ملغاة", returned: "مرتجعة" },
      },
    };
    const { statement, labels } = queries[kind];
    const { rows } = await db.execute(statement);
    const row = rows[0] as Record<string, unknown> | undefined;
    if (rows.length !== 1 || !row) throw invalid();
    const metrics = Object.entries(labels).map(([key, label]) => {
      const raw = row[key];
      if (typeof raw !== "number" && (typeof raw !== "string" || !/^\d+$/.test(raw))) throw invalid();
      const value = Number(raw);
      if (!Number.isSafeInteger(value) || value < 0) throw invalid();
      return { label, value };
    });
    return { ...header, metrics: Number(row.total) > 0 ? metrics : [] };
  });
