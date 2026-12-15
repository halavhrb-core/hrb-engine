import { z } from "zod";
import { previewOpeningBalances } from "../services/contractServiceHelpers.mjs";
import { TRPCError } from "@trpc/server";
import { sql } from "drizzle-orm";
import { admittedEnterpriseProcedure, router } from "../_core/trpc";
import { getDb } from "../db";
import { resolveTenantId } from "./_helpers";

const accountingProcedure = admittedEnterpriseProcedure("accounting", "accounting");
type Row = Record<string, unknown>;

async function rows<T = Row>(statement: ReturnType<typeof sql>): Promise<T[]> {
  const db = await getDb();
  if (!db) throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "قاعدة البيانات غير متاحة" });
  const result = await db.execute(statement);
  return (result.rows ?? []) as T[];
}

function isValidDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split("-").map(Number);
  const parsed = new Date(Date.UTC(year, month - 1, day));
  return parsed.getUTCFullYear() === year && parsed.getUTCMonth() === month - 1 && parsed.getUTCDate() === day;
}
const accountingDate = z.string().trim().refine(isValidDate, { message: "التاريخ يجب أن يكون YYYY-MM-DD صالحًا" });
function assertRange(from?: string, to?: string): void {
  if (from && to && from > to) throw new TRPCError({ code: "BAD_REQUEST", message: "بداية الفترة يجب ألا تتجاوز نهايتها" });
}

export const accountingBaselineRouter = router({
  // Validate opening balances against the authenticated tenant's active chart.
  // No journal is created or posted; use the existing reviewed journal workflow afterwards.
  previewOpeningBalances: accountingProcedure.input(z.object({
    lines: z.array(z.object({
      accountCode: z.string().trim().min(1).max(32),
      debit: z.string().max(15),
      credit: z.string().max(15),
    }).strict()).min(2).max(500),
  }).strict()).mutation(async ({ ctx, input }) => {
    const tenantId = resolveTenantId(ctx.user);
    const codes = [...new Set(input.lines.map(line => line.accountCode))];
    const accounts = await rows<{ id: number; code: string; name: string; type: string }>(sql`
      SELECT id, code, name, type FROM accounts
      WHERE tenant_id = ${tenantId} AND is_active = true
        AND code IN (${sql.join(codes.map(code => sql`${code}`), sql`, `)})
    `);
    return previewOpeningBalances(input.lines, accounts);
  }),

  receivablesAging: accountingProcedure.input(z.object({ asOf: accountingDate.optional() }).optional()).query(async ({ ctx, input }) => {
    const tenantId = resolveTenantId(ctx.user);
    const asOf = input?.asOf ?? new Date().toISOString().slice(0, 10);
    const detail = await rows<{ invoiceId:number; invoiceNumber:string; customerId:number|null; customerName:string|null; dueDate:string; grossAmount:string; paidAmount:string; outstandingAmount:string; daysPastDue:number; bucket:string }>(sql`
      WITH paid AS (
        SELECT p.invoice_id, COALESCE(SUM(p.amount::numeric),0) AS paid_amount
        FROM payments p
        WHERE p.tenant_id=${tenantId} AND p.payment_status='PAID' AND p.invoice_id IS NOT NULL
          AND (to_timestamp(COALESCE(p.paid_at,p.created_at)/1000.0) AT TIME ZONE 'Asia/Riyadh')::date <= ${asOf}::date
        GROUP BY p.invoice_id
      ), base AS (
        SELECT i.id AS invoice_id, i.invoicenumber AS invoice_number, i.customerid AS customer_id,
               c.name AS customer_name, COALESCE(i.duedate::date,i.createdat::date) AS due_date,
               (i.amount::numeric+COALESCE(i.tax::numeric,0)) AS gross_amount,
               COALESCE(paid.paid_amount,0) AS paid_amount,
               GREATEST((i.amount::numeric+COALESCE(i.tax::numeric,0))-COALESCE(paid.paid_amount,0),0) AS outstanding_amount,
               (${asOf}::date-COALESCE(i.duedate::date,i.createdat::date))::int AS days_past_due
        FROM invoices i
        LEFT JOIN customers c ON c.id=i.customerid AND c.tenant_id=i.tenant_id
        LEFT JOIN paid ON paid.invoice_id=i.id
        WHERE i.tenant_id=${tenantId} AND i.status<>'cancelled' AND i.createdat::date<=${asOf}::date
      )
      SELECT invoice_id AS "invoiceId", invoice_number AS "invoiceNumber", customer_id AS "customerId",
             customer_name AS "customerName", due_date::text AS "dueDate", gross_amount AS "grossAmount",
             paid_amount AS "paidAmount", outstanding_amount AS "outstandingAmount", days_past_due AS "daysPastDue",
             CASE WHEN days_past_due<=0 THEN 'current' WHEN days_past_due<=30 THEN '1_30' WHEN days_past_due<=60 THEN '31_60' WHEN days_past_due<=90 THEN '61_90' ELSE '91_plus' END AS bucket
      FROM base WHERE outstanding_amount>0 ORDER BY days_past_due DESC, invoice_id
    `);
    const buckets: Record<string, number> = { current:0, "1_30":0, "31_60":0, "61_90":0, "91_plus":0 };
    let totalOutstanding=0;
    for (const item of detail) { const amount=Number(item.outstandingAmount??0); totalOutstanding+=amount; buckets[item.bucket]=(buckets[item.bucket]??0)+amount; }
    return { asOf, totalOutstanding, buckets, invoices: detail };
  }),

  customerSubledger: accountingProcedure.input(z.object({ customerId:z.number().int().positive(), dateFrom:accountingDate.optional(), dateTo:accountingDate.optional() })).query(async ({ ctx, input }) => {
    assertRange(input.dateFrom,input.dateTo);
    const tenantId=resolveTenantId(ctx.user);
    const exists=await rows<{id:number}>(sql`SELECT id FROM customers WHERE id=${input.customerId} AND tenant_id=${tenantId} LIMIT 1`);
    if (!exists[0]) throw new TRPCError({ code:"NOT_FOUND", message:"العميل غير موجود داخل المؤسسة الحالية" });
    const fromFilter=input.dateFrom?sql`AND event_date>=${input.dateFrom}::date`:sql``;
    const toFilter=input.dateTo?sql`AND event_date<=${input.dateTo}::date`:sql``;
    return rows(sql`
      WITH ledger AS (
        SELECT i.createdat::date AS event_date,'invoice'::text AS kind,i.id::text AS source_id,i.invoicenumber::text AS reference,
               (i.amount::numeric+COALESCE(i.tax::numeric,0)) AS debit,0::numeric AS credit
        FROM invoices i WHERE i.tenant_id=${tenantId} AND i.customerid=${input.customerId} AND i.status<>'cancelled'
        UNION ALL
        SELECT to_timestamp(COALESCE(p.paid_at,p.created_at)/1000.0)::date AS event_date,'payment'::text AS kind,p.id::text AS source_id,
               COALESCE(p.reference_number,p.external_id)::text AS reference,0::numeric AS debit,p.amount::numeric AS credit
        FROM payments p WHERE p.tenant_id=${tenantId} AND p.customer_id=${input.customerId} AND p.payment_status='PAID'
      )
      SELECT event_date::text AS date,kind,source_id AS "sourceId",reference,debit,credit,
             SUM(debit-credit) OVER (ORDER BY event_date,kind,source_id ROWS UNBOUNDED PRECEDING) AS balance
      FROM ledger WHERE true ${fromFilter} ${toFilter} ORDER BY event_date,kind,source_id
    `);
  }),

  trialBalance: accountingProcedure.input(z.object({ asOf:accountingDate.optional() }).optional()).query(async ({ ctx, input }) => {
    const tenantId=resolveTenantId(ctx.user); const asOf=input?.asOf??new Date().toISOString().slice(0,10);
    const data=await rows<{id:number;code:string;name:string;type:string;category:string|null;debit:string;credit:string;debitBalance:string;creditBalance:string}>(sql`
      WITH activity AS (
        SELECT jl.account_id,COALESCE(SUM(jl.debit::numeric),0) AS debit,COALESCE(SUM(jl.credit::numeric),0) AS credit
        FROM journal_lines jl JOIN journal_entries je ON je.id=jl.entry_id AND je.tenant_id=${tenantId}
        WHERE je.status='posted' AND je.date<=${asOf} GROUP BY jl.account_id
      )
      SELECT a.id,a.code,a.name,a.type,a.category,COALESCE(activity.debit,0) AS debit,COALESCE(activity.credit,0) AS credit,
             GREATEST(COALESCE(activity.debit,0)-COALESCE(activity.credit,0),0) AS "debitBalance",
             GREATEST(COALESCE(activity.credit,0)-COALESCE(activity.debit,0),0) AS "creditBalance"
      FROM accounts a LEFT JOIN activity ON activity.account_id=a.id WHERE a.tenant_id=${tenantId} ORDER BY a.code
    `);
    const totals=data.reduce<{debit:number;credit:number}>((acc,row)=>({ debit:acc.debit+Number(row.debit??0), credit:acc.credit+Number(row.credit??0) }),{debit:0,credit:0});
    return { asOf, balanced:Math.abs(totals.debit-totals.credit)<=0.01, totals, accounts:data };
  }),

  incomeStatement: accountingProcedure.input(z.object({ dateFrom:accountingDate,dateTo:accountingDate })).query(async ({ ctx, input }) => {
    assertRange(input.dateFrom,input.dateTo); const tenantId=resolveTenantId(ctx.user);
    const lines=await rows<{id:number;code:string;name:string;type:string;category:string|null;amount:string}>(sql`
      SELECT a.id,a.code,a.name,a.type,a.category,
             COALESCE(SUM(CASE WHEN a.type='revenue' THEN jl.credit::numeric-jl.debit::numeric ELSE jl.debit::numeric-jl.credit::numeric END),0) AS amount
      FROM journal_lines jl JOIN journal_entries je ON je.id=jl.entry_id AND je.tenant_id=${tenantId} AND je.status='posted'
      JOIN accounts a ON a.id=jl.account_id AND a.tenant_id=je.tenant_id
      WHERE je.date>=${input.dateFrom} AND je.date<=${input.dateTo} AND a.type IN ('revenue','expense')
      GROUP BY a.id,a.code,a.name,a.type,a.category ORDER BY a.type DESC,a.code
    `);
    let revenue=0,expenses=0; for (const line of lines) { if(line.type==='revenue') revenue+=Number(line.amount??0); if(line.type==='expense') expenses+=Number(line.amount??0); }
    return { dateFrom:input.dateFrom,dateTo:input.dateTo,revenue,expenses,netProfit:revenue-expenses,lines };
  }),

  balanceSheet: accountingProcedure.input(z.object({ asOf:accountingDate.optional() }).optional()).query(async ({ ctx, input }) => {
    const tenantId=resolveTenantId(ctx.user); const asOf=input?.asOf??new Date().toISOString().slice(0,10);
    const lines=await rows<{id:number;code:string;name:string;type:string;category:string|null;amount:string}>(sql`
      SELECT a.id,a.code,a.name,a.type,a.category,
             COALESCE(SUM(CASE WHEN a.type='asset' THEN jl.debit::numeric-jl.credit::numeric ELSE jl.credit::numeric-jl.debit::numeric END),0) AS amount
      FROM journal_lines jl JOIN journal_entries je ON je.id=jl.entry_id AND je.tenant_id=${tenantId} AND je.status='posted'
      JOIN accounts a ON a.id=jl.account_id AND a.tenant_id=je.tenant_id
      WHERE je.date<=${asOf} AND a.type IN ('asset','liability','equity') GROUP BY a.id,a.code,a.name,a.type,a.category ORDER BY a.type,a.code
    `);
    let assets=0,liabilities=0,equity=0; for(const line of lines){ if(line.type==='asset')assets+=Number(line.amount??0); if(line.type==='liability')liabilities+=Number(line.amount??0); if(line.type==='equity')equity+=Number(line.amount??0); }
    const currentEarningsRows=await rows<{amount:string}>(sql`
      SELECT COALESCE(SUM(CASE WHEN a.type='revenue' THEN jl.credit::numeric-jl.debit::numeric ELSE -(jl.debit::numeric-jl.credit::numeric) END),0) AS amount
      FROM journal_lines jl JOIN journal_entries je ON je.id=jl.entry_id AND je.tenant_id=${tenantId} AND je.status='posted'
      JOIN accounts a ON a.id=jl.account_id AND a.tenant_id=je.tenant_id WHERE je.date<=${asOf} AND a.type IN ('revenue','expense')
    `);
    const currentEarnings=Number(currentEarningsRows[0]?.amount??0); const equityWithCurrentEarnings=equity+currentEarnings;
    return { asOf,assets,liabilities,equity,currentEarnings,equityWithCurrentEarnings,equationDelta:assets-liabilities-equityWithCurrentEarnings,lines };
  }),
});
