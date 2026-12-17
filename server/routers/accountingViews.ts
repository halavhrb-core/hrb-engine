import { z } from "zod";
import { TRPCError } from "@trpc/server";
import { sql } from "drizzle-orm";
import { admittedEnterpriseProcedure } from "../_core/trpc";
import { requireDb } from "./_helpers";

const read = admittedEnterpriseProcedure("accounting", "accounting");
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(value => {
  const at = new Date(value + "T00:00:00Z");
  return value >= "0001-01-01" && Number.isFinite(at.getTime()) && at.toISOString().slice(0,10) === value;
});
const period = { from: date, to: date, page: z.number().int().min(1).max(Math.ceil(2147483647 / 25)) };
const ordered = (input: {from: string; to: string}) => input.from <= input.to;
const id = z.number().int().positive().max(2147483647);
const money = z.string().regex(/^-?\d+(?:\.\d{1,2})?$/);
// Preserve decimal precision across PostgreSQL numeric strings.
function cents(value: string) {
  const [units, fraction = ""] = value.replace(/^-/, "").split(".");
  return BigInt(units + fraction.padEnd(2, "0")) * (value.startsWith("-") ? -1n : 1n);
}
const account = z.object({ id, code: z.string(), name: z.string(), active: z.boolean() });
const ledger = z.object({
  opening: money, debit: money, credit: money, closing: money,
  total: z.number().int().nonnegative(),
  lines: z.array(z.object({
    id, entry: z.string(), day: date, description: z.string(), debit: money, credit: money,
  })),
}).refine(r => cents(r.opening) + cents(r.debit) - cents(r.credit) === cents(r.closing));
const invoiceTaxes = z.object({
  total: z.number().int().nonnegative(), missing: z.number().int().nonnegative(),
  recorded: money.nullable(),
  lines: z.array(z.object({
    id, number: z.string(), day: date, amount: money, tax: money.nullable(),
    status: z.enum(["sent", "paid", "overdue"]),
  })),
}).refine(r => r.missing <= r.total && ((r.missing === r.total) === (r.recorded === null)));
function session(tenantId: string, userId: number) {
  return JSON.stringify([tenantId, userId]);
}

// The authenticated user selects a ledger to inspect. Names and codes never
// grant a bank, fixed-asset, depreciation or zakat classification.
export const accountingViews = {
  statementAccounts: read.input(z.object({}).strict()).query(async ({ ctx }) => {
    const db = await requireDb();
    const result = await db.execute(sql`
      SELECT id, code, name, is_active AS active FROM accounts
      WHERE tenant_id = ${ctx.tenantId} ORDER BY code, id
    `);
    return { session: session(ctx.tenantId, ctx.user.id), accounts: z.array(account).parse(result.rows) };
  }),

  postedStatement: read.input(z.object({ ...period, accountId: id }).strict().refine(ordered))
    .query(async ({ ctx, input }) => {
      const db = await requireDb();
      const offset = (input.page - 1) * 25;
      // Full-period totals and the requested page share a single snapshot.
      const result = await db.execute(sql`
        WITH chosen AS (
          SELECT id, tenant_id FROM accounts
          WHERE tenant_id = ${ctx.tenantId} AND id = ${input.accountId}
        ), posted AS (
          SELECT jl.id, je.entry_number AS entry, je.date AS day,
                 COALESCE(NULLIF(jl.description, ''), je.description) AS description,
                 jl.debit, jl.credit
          FROM chosen a
          JOIN journal_lines jl ON jl.account_id = a.id
          JOIN journal_entries je ON je.id = jl.entry_id AND je.tenant_id = a.tenant_id
          WHERE je.tenant_id = ${ctx.tenantId} AND je.status = 'posted' AND je.date <= ${input.to}
        ), activity AS (
          SELECT * FROM posted WHERE day >= ${input.from}
        ), selected_page AS (
          SELECT * FROM activity ORDER BY day DESC, id DESC LIMIT 25 OFFSET ${offset}
        )
        SELECT
          (SELECT COALESCE(SUM(debit-credit),0)::text FROM posted WHERE day < ${input.from}) AS opening,
          (SELECT COALESCE(SUM(debit),0)::text FROM activity) AS debit,
          (SELECT COALESCE(SUM(credit),0)::text FROM activity) AS credit,
          (SELECT COALESCE(SUM(debit-credit),0)::text FROM posted) AS closing,
          (SELECT COUNT(*)::int FROM activity) AS total,
          (SELECT COALESCE(json_agg(json_build_object(
            'id',id, 'entry',entry, 'day',day, 'description',description,
            'debit',debit::text, 'credit',credit::text
          ) ORDER BY day DESC, id DESC), '[]'::json) FROM selected_page) AS lines
        FROM chosen
      `);
      if (result.rows.length === 0) throw new TRPCError({code: "NOT_FOUND", message:"الحساب غير متاح"});
      return { session: session(ctx.tenantId, ctx.user.id), ...ledger.parse(result.rows[0]) };
    }),

  invoiceTaxes: read.input(z.object(period).strict().refine(ordered))
    .query(async ({ ctx, input }) => {
      const db = await requireDb();
      const offset = (input.page - 1) * 25;
      const result = await db.execute(sql`
        WITH issued AS (
          SELECT id, invoicenumber, createdat, amount, tax, status
          FROM invoices WHERE tenant_id = ${ctx.tenantId}
            AND status IN ('sent','paid','overdue')
            AND createdat >= ${input.from}::date AND createdat < (${input.to}::date + 1)
        ), selected_page AS (
          SELECT * FROM issued ORDER BY createdat DESC, id DESC LIMIT 25 OFFSET ${offset}
        )
        SELECT COUNT(*)::int AS total, (COUNT(*)-COUNT(tax))::int AS missing,
               SUM(tax)::text AS recorded,
               (SELECT COALESCE(json_agg(json_build_object(
                 'id',id, 'number',invoicenumber, 'day',to_char(createdat,'YYYY-MM-DD'),
                 'amount',amount::text, 'tax',tax::text, 'status',status
               ) ORDER BY createdat DESC, id DESC), '[]'::json) FROM selected_page) AS lines
        FROM issued
      `);
      return { session: session(ctx.tenantId, ctx.user.id), ...invoiceTaxes.parse(result.rows[0]) };
    }),
};
