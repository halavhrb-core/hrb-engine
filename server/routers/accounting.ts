import { z } from 'zod';
import { protectedProcedure, router } from '../_core/trpc';
import { getDb } from '../db';
import { sql } from 'drizzle-orm';

async function q<T = Record<string, unknown>>(query: string, params: (string | number | null)[] = []): Promise<T[]> {
  const db = await getDb();
  if (!db) return [];
  let i = 0;
  const raw = query.replace(/\?/g, () => {
    const val = params[i++];
    if (val === null || val === undefined) return 'NULL';
    if (typeof val === 'string') return `'${val.replace(/'/g, "''")}'`;
    return String(val);
  });
  const result = await db.execute(sql.raw(raw)) as unknown as [T[], unknown];
  return result[0] ?? [];
}

async function qInsert(query: string, params: (string | number | null)[] = []): Promise<number> {
  const db = await getDb();
  if (!db) return 0;
  let i = 0;
  const raw = query.replace(/\?/g, () => {
    const val = params[i++];
    if (val === null || val === undefined) return 'NULL';
    if (typeof val === 'string') return `'${val.replace(/'/g, "''")}'`;
    return String(val);
  });
  const result = await db.execute(sql.raw(raw)) as unknown as [{ insertId: number }, unknown];
  return result[0]?.insertId ?? 0;
}

export const accountingRouter = router({
  // ── دليل الحسابات ──
  getAccounts: protectedProcedure
    .input(z.object({ type: z.string().optional() }).optional())
    .query(async ({ input }) => {
      if (input?.type) {
        return q(`SELECT * FROM accounts WHERE is_active=1 AND type='${input.type}' ORDER BY code`);
      }
      return q(`SELECT * FROM accounts WHERE is_active=1 ORDER BY code`);
    }),

  // ── القيود اليومية ──
  getJournalEntries: protectedProcedure
    .input(z.object({
      status: z.string().optional(),
      type: z.string().optional(),
      limit: z.number().default(50),
    }).optional())
    .query(async ({ input }) => {
      let where = `1=1`;
      if (input?.status) where += ` AND status='${input.status}'`;
      if (input?.type) where += ` AND type='${input.type}'`;
      const lim = input?.limit ?? 50;
      return q(`SELECT * FROM journal_entries WHERE ${where} ORDER BY created_at DESC LIMIT ${lim}`);
    }),

  getJournalEntry: protectedProcedure
    .input(z.object({ id: z.number() }))
    .query(async ({ input }) => {
      const entries = await q(`SELECT * FROM journal_entries WHERE id=${input.id}`);
      const lines = await q(`SELECT * FROM journal_lines WHERE entry_id=${input.id} ORDER BY id`);
      return { entry: entries[0] ?? null, lines };
    }),

  createJournalEntry: protectedProcedure
    .input(z.object({
      date: z.string(),
      description: z.string().min(1),
      reference: z.string().optional(),
      type: z.enum(['manual', 'expense', 'inventory', 'auto']).default('manual'),
      lines: z.array(z.object({
        accountId: z.number(),
        accountCode: z.string(),
        accountName: z.string(),
        debit: z.number().min(0),
        credit: z.number().min(0),
        description: z.string().optional(),
      })).min(2),
    }))
    .mutation(async ({ input, ctx }) => {
      const totalDebit = input.lines.reduce((s, l) => s + l.debit, 0);
      const totalCredit = input.lines.reduce((s, l) => s + l.credit, 0);
      if (Math.abs(totalDebit - totalCredit) > 0.01) {
        throw new Error('القيد غير متوازن — مجموع المدين يجب أن يساوي مجموع الدائن');
      }
      const countRows = await q<{ cnt: number }>(`SELECT COUNT(*) as cnt FROM journal_entries`);
      const count = Number((countRows[0] as any)?.cnt ?? 0);
      const entryNumber = `JE-${new Date().getFullYear()}-${String(count + 1).padStart(3, '0')}`;
      const now = Date.now();
      const userName = (ctx.user as any)?.name ?? 'user';
      const entryId = await qInsert(
        `INSERT INTO journal_entries (tenant_id, entry_number, date, description, reference, type, status, total_debit, total_credit, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, 'draft', ?, ?, ?, ?)`,
        ['default', entryNumber, input.date, input.description, input.reference ?? null, input.type, totalDebit, totalCredit, userName, now]
      );
      for (const line of input.lines) {
        await qInsert(
          `INSERT INTO journal_lines (entry_id, account_id, account_code, account_name, debit, credit, description, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
          [entryId, line.accountId, line.accountCode, line.accountName, line.debit, line.credit, line.description ?? null, now]
        );
      }
      return { id: entryId, entryNumber, status: 'draft' };
    }),

  postJournalEntry: protectedProcedure
    .input(z.object({ id: z.number() }))
    .mutation(async ({ input }) => {
      await q(`UPDATE journal_entries SET status='posted', posted_at=${Date.now()} WHERE id=${input.id} AND status='draft'`);
      return { success: true };
    }),

  // ── دفتر الأستاذ ──
  getLedger: protectedProcedure
    .input(z.object({ accountId: z.number().optional() }).optional())
    .query(async ({ input }) => {
      const where = input?.accountId ? `AND jl.account_id=${input.accountId}` : '';
      return q(`SELECT jl.*, je.entry_number, je.date, je.description as entry_desc, je.status
         FROM journal_lines jl
         JOIN journal_entries je ON jl.entry_id = je.id
         WHERE je.status='posted' ${where}
         ORDER BY je.date DESC, jl.id LIMIT 100`);
    }),

  // ── المصروفات ──
  getExpenses: protectedProcedure
    .input(z.object({ type: z.string().optional() }).optional())
    .query(async ({ input }) => {
      if (input?.type) {
        return q(`SELECT * FROM expenses WHERE type='${input.type}' ORDER BY created_at DESC`);
      }
      return q(`SELECT * FROM expenses ORDER BY created_at DESC`);
    }),

  getExpenseCategories: protectedProcedure.query(async () => {
    return q(`SELECT * FROM expense_categories WHERE is_active=1 ORDER BY type, name`);
  }),

  createExpense: protectedProcedure
    .input(z.object({
      categoryId: z.number(),
      categoryName: z.string(),
      type: z.enum(['inventory', 'admin', 'operational']),
      amount: z.number().positive(),
      description: z.string().min(1),
      date: z.string(),
      vendor: z.string().optional(),
      reference: z.string().optional(),
    }))
    .mutation(async ({ input, ctx }) => {
      const now = Date.now();
      const userName = (ctx.user as any)?.name ?? 'user';
      const id = await qInsert(
        `INSERT INTO expenses (tenant_id, category_id, category_name, type, amount, description, date, vendor, reference, status, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?)`,
        ['default', input.categoryId, input.categoryName, input.type, input.amount, input.description, input.date, input.vendor ?? null, input.reference ?? null, userName, now]
      );
      return { id };
    }),

  // ── ملخص مالي ──
  getFinancialSummary: protectedProcedure.query(async () => {
    const revenue = await q<{ total: number }>(`SELECT COALESCE(SUM(balance),0) as total FROM accounts WHERE type='revenue'`);
    const expenses = await q<{ total: number }>(`SELECT COALESCE(SUM(balance),0) as total FROM accounts WHERE type='expense'`);
    const assets = await q<{ total: number }>(`SELECT COALESCE(SUM(balance),0) as total FROM accounts WHERE type='asset'`);
    const liabilities = await q<{ total: number }>(`SELECT COALESCE(SUM(balance),0) as total FROM accounts WHERE type='liability'`);
    const pendingEntries = await q<{ cnt: number }>(`SELECT COUNT(*) as cnt FROM journal_entries WHERE status='draft'`);
    const pendingExpenses = await q<{ cnt: number }>(`SELECT COUNT(*) as cnt FROM expenses WHERE status='pending'`);
    return {
      totalRevenue: Number((revenue[0] as any)?.total ?? 0),
      totalExpenses: Number((expenses[0] as any)?.total ?? 0),
      netProfit: Number((revenue[0] as any)?.total ?? 0) - Number((expenses[0] as any)?.total ?? 0),
      totalAssets: Number((assets[0] as any)?.total ?? 0),
      totalLiabilities: Number((liabilities[0] as any)?.total ?? 0),
      pendingEntries: Number((pendingEntries[0] as any)?.cnt ?? 0),
      pendingExpenses: Number((pendingExpenses[0] as any)?.cnt ?? 0),
    };
  }),
});
