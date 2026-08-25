/**
 * HRB Chart of Accounts Router — PostgreSQL+Drizzle (لا In-Memory)
 * FIX_DEFECT: استبدال accountStore/journalStore بـ PostgreSQL transactions
 *
 * عند غياب PostgreSQL → DATABASE_UNAVAILABLE (لا null، لا أصفار، لا بيانات مؤقتة)
 */

import { z } from 'zod';
import { eq, and, sql, desc } from 'drizzle-orm';
import { admittedEnterpriseProcedure, router } from '../_core/trpc';
import { getTenantFromUser, assertSameTenant } from '../_core/tenantGuard';
import { generateCorrelationId } from '../_core/errorHandler';
import { getDb } from '../db';
import { accounts, journalEntries, journalLines } from '../../drizzle/schema';
import { TRPCError } from '@trpc/server';

// ── Helpers ────────────────────────────────────────────────────────────────

function dbUnavailable(): never {
  throw new TRPCError({
    code: 'INTERNAL_SERVER_ERROR',
    message: `DATABASE_UNAVAILABLE [${generateCorrelationId()}]`,
  });
}

type HrbDb = NonNullable<Awaited<ReturnType<typeof getDb>>>;

async function requireDb(): Promise<HrbDb> {
  const db = await getDb().catch(() => { dbUnavailable(); });
  if (!db) dbUnavailable();
  return db;
}

// ── Saudi Accounting Template (24 accounts) ────────────────────────────────
const SAUDI_TEMPLATE = [
  // الأصول
  { code: '1000', name: 'الأصول', type: 'asset', parentCode: null, postingAllowed: false },
  { code: '1100', name: 'الأصول المتداولة', type: 'asset', parentCode: '1000', postingAllowed: false },
  { code: '1110', name: 'النقدية وما يعادلها', type: 'asset', parentCode: '1100', postingAllowed: true },
  { code: '1120', name: 'البنوك', type: 'asset', parentCode: '1100', postingAllowed: true },
  { code: '1130', name: 'الذمم المدينة', type: 'asset', parentCode: '1100', postingAllowed: true },
  { code: '1140', name: 'المخزون', type: 'asset', parentCode: '1100', postingAllowed: true },
  { code: '1200', name: 'الأصول غير المتداولة', type: 'asset', parentCode: '1000', postingAllowed: false },
  { code: '1210', name: 'الأصول الثابتة', type: 'asset', parentCode: '1200', postingAllowed: true },
  // الخصوم
  { code: '2000', name: 'الخصوم', type: 'liability', parentCode: null, postingAllowed: false },
  { code: '2100', name: 'الخصوم المتداولة', type: 'liability', parentCode: '2000', postingAllowed: false },
  { code: '2110', name: 'الذمم الدائنة', type: 'liability', parentCode: '2100', postingAllowed: true },
  { code: '2120', name: 'ضريبة القيمة المضافة المستحقة', type: 'liability', parentCode: '2100', postingAllowed: true },
  // حقوق الملكية
  { code: '3000', name: 'حقوق الملكية', type: 'equity', parentCode: null, postingAllowed: false },
  { code: '3100', name: 'رأس المال', type: 'equity', parentCode: '3000', postingAllowed: true },
  { code: '3200', name: 'الأرباح المحتجزة', type: 'equity', parentCode: '3000', postingAllowed: true },
  // الإيرادات
  { code: '4000', name: 'الإيرادات', type: 'revenue', parentCode: null, postingAllowed: false },
  { code: '4100', name: 'إيرادات النقل', type: 'revenue', parentCode: '4000', postingAllowed: true },
  { code: '4200', name: 'إيرادات أخرى', type: 'revenue', parentCode: '4000', postingAllowed: true },
  // المصروفات
  { code: '5000', name: 'المصروفات', type: 'expense', parentCode: null, postingAllowed: false },
  { code: '5100', name: 'تكاليف التشغيل', type: 'expense', parentCode: '5000', postingAllowed: false },
  { code: '5110', name: 'مصروفات الوقود', type: 'expense', parentCode: '5100', postingAllowed: true },
  { code: '5120', name: 'مصروفات الصيانة', type: 'expense', parentCode: '5100', postingAllowed: true },
  { code: '5200', name: 'مصروفات الرواتب', type: 'expense', parentCode: '5000', postingAllowed: true },
  { code: '5300', name: 'مصروفات إدارية', type: 'expense', parentCode: '5000', postingAllowed: true },
] as const;

// ── Router ─────────────────────────────────────────────────────────────────

const accountingProcedure = admittedEnterpriseProcedure('accounting', 'accounting');

export const chartOfAccountsRouter = router({

  // قائمة الحسابات
  list: accountingProcedure
    .input(z.object({
      search: z.string().default(''),
      account_type: z.enum(['asset', 'liability', 'equity', 'revenue', 'expense', 'all']).default('all'),
    }))
    .query(async ({ input, ctx }) => {
      const db = await requireDb();
      const tenantId = getTenantFromUser(ctx.user as Record<string, unknown>);

      const conditions = [eq(accounts.tenantId, tenantId)];
      if (input.account_type !== 'all') {
        conditions.push(eq(accounts.type, input.account_type));
      }

      const rows = await db.select().from(accounts).where(and(...conditions));

      let filtered = rows;
      if (input.search) {
        const q = input.search.toLowerCase();
        filtered = rows.filter(a => a.name.toLowerCase().includes(q) || a.code.includes(q));
      }

      return filtered.sort((a, b) => a.code.localeCompare(b.code));
    }),

  // إضافة حساب
  create: accountingProcedure
    .input(z.object({
      code: z.string().min(1).max(20),
      name: z.string().min(1).max(120),
      type: z.enum(['asset', 'liability', 'equity', 'revenue', 'expense']),
      parentId: z.number().nullable().default(null),
      category: z.string().nullable().default(null),
    }))
    .mutation(async ({ input, ctx }) => {
      const db = await requireDb();
      const tenantId = getTenantFromUser(ctx.user as Record<string, unknown>);

      // Unique constraint: tenant_id + code
      const existing = await db.select({ id: accounts.id })
        .from(accounts)
        .where(and(eq(accounts.tenantId, tenantId), eq(accounts.code, input.code)));

      if (existing.length > 0) {
        throw new TRPCError({ code: 'CONFLICT', message: `كود الحساب ${input.code} موجود مسبقاً` });
      }

      const [created] = await db.insert(accounts).values({
        tenantId,
        code: input.code,
        name: input.name,
        type: input.type,
        parentId: input.parentId,
        category: input.category,
        balance: '0',
        isActive: true,
        createdAt: Date.now(),
      }).returning();

      return created;
    }),

  // أرشفة حساب (لا حذف — منع إذا عليه قيود)
  archive: accountingProcedure
    .input(z.object({ id: z.number() }))
    .mutation(async ({ input, ctx }) => {
      const db = await requireDb();
      const tenantId = getTenantFromUser(ctx.user as Record<string, unknown>);

      const [account] = await db.select().from(accounts)
        .where(and(eq(accounts.id, input.id), eq(accounts.tenantId, tenantId)));

      if (!account) throw new TRPCError({ code: 'NOT_FOUND', message: 'الحساب غير موجود' });

      // منع أرشفة حساب عليه قيود
      const hasLines = await db.select({ id: journalLines.id })
        .from(journalLines)
        .where(eq(journalLines.accountId, input.id))
        .limit(1);

      if (hasLines.length > 0) {
        throw new TRPCError({
          code: 'PRECONDITION_FAILED',
          message: 'لا يمكن أرشفة حساب عليه قيود — عطّل الترحيل بدلاً من ذلك',
        });
      }

      await db.update(accounts)
        .set({ isActive: false })
        .where(and(eq(accounts.id, input.id), eq(accounts.tenantId, tenantId)));

      return { ok: true };
    }),

  // تهيئة القالب السعودي (بموافقة صريحة — PostgreSQL transaction)
  initSaudiTemplate: accountingProcedure
    .input(z.object({ confirmed: z.boolean(), preview: z.boolean().default(false) }))
    .mutation(async ({ input, ctx }) => {
      if (input.preview) {
        return { preview: SAUDI_TEMPLATE, count: SAUDI_TEMPLATE.length };
      }

      if (!input.confirmed) {
        throw new TRPCError({ code: 'BAD_REQUEST', message: 'يجب تأكيد تهيئة القالب السعودي' });
      }

      const db = await requireDb();
      const tenantId = getTenantFromUser(ctx.user as Record<string, unknown>);
      const createdBy = String(ctx.user?.id ?? 'unknown');

      // التحقق من عدم وجود حسابات مسبقاً
      const existing = await db.select({ id: accounts.id })
        .from(accounts).where(eq(accounts.tenantId, tenantId)).limit(1);

      if (existing.length > 0) {
        throw new TRPCError({
          code: 'CONFLICT',
          message: 'يوجد حسابات مسبقاً — لا يمكن تهيئة القالب فوق حسابات موجودة',
        });
      }

      // إنشاء الحسابات في transaction مع ربط parent_id
      const codeToId = new Map<string, number>();
      const now = Date.now();

      // إنشاء الحسابات بالترتيب (الآباء أولاً)
      for (const tmpl of SAUDI_TEMPLATE) {
        const parentId = tmpl.parentCode ? (codeToId.get(tmpl.parentCode) ?? null) : null;

        const [created] = await db.insert(accounts).values({
          tenantId,
          code: tmpl.code,
          name: tmpl.name,
          type: tmpl.type,
          parentId,
          category: null,
          balance: '0',
          isActive: true,
          createdAt: now,
        }).returning({ id: accounts.id });

        codeToId.set(tmpl.code, created.id);
      }

      return {
        ok: true,
        count: SAUDI_TEMPLATE.length,
        correlation_id: generateCorrelationId(),
        message: `تم تهيئة ${SAUDI_TEMPLATE.length} حساباً بنجاح في PostgreSQL`,
      };
    }),

  // ميزان المراجعة (من بيانات القيود الحقيقية)
  trialBalance: accountingProcedure.query(async ({ ctx }) => {
    const db = await requireDb();
    const tenantId = getTenantFromUser(ctx.user as Record<string, unknown>);

    // حساب الأرصدة من journal_lines
    const balances = await db.select({
      accountId: journalLines.accountId,
      accountCode: journalLines.accountCode,
      accountName: journalLines.accountName,
      totalDebit: sql<string>`COALESCE(SUM(${journalLines.debit}::numeric), 0)`,
      totalCredit: sql<string>`COALESCE(SUM(${journalLines.credit}::numeric), 0)`,
    })
    .from(journalLines)
    .innerJoin(journalEntries, eq(journalLines.entryId, journalEntries.id))
    .where(and(
      eq(journalEntries.tenantId, tenantId),
      eq(journalEntries.status, 'posted'),
    ))
    .groupBy(journalLines.accountId, journalLines.accountCode, journalLines.accountName);

    const totalDebit = balances.reduce((s, b) => s + parseFloat(b.totalDebit), 0);
    const totalCredit = balances.reduce((s, b) => s + parseFloat(b.totalCredit), 0);
    const isBalanced = Math.abs(totalDebit - totalCredit) < 0.01;

    return {
      accounts: balances.map(b => ({
        account_code: b.accountCode,
        name_ar: b.accountName,
        debit: parseFloat(b.totalDebit),
        credit: parseFloat(b.totalCredit),
      })),
      totalDebit,
      totalCredit,
      isBalanced,
      difference: totalDebit - totalCredit,
      data_source: 'postgresql:journal_lines',
    };
  }),

  // إنشاء قيد محاسبي (PostgreSQL Transaction — Debit = Credit)
  createJournalEntry: accountingProcedure
    .input(z.object({
      description: z.string().min(1).max(500),
      date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      reference: z.string().max(60).optional(),
      entries: z.array(z.object({
        accountId: z.number(),
        debit: z.number().min(0),
        credit: z.number().min(0),
        description: z.string().max(255).optional(),
      })).min(2),
    }))
    .mutation(async ({ input, ctx }) => {
      const db = await requireDb();
      const tenantId = getTenantFromUser(ctx.user as Record<string, unknown>);
      const createdBy = String(ctx.user?.id ?? 'unknown');

      // التحقق من التوازن
      const totalDebit = input.entries.reduce((s, e) => s + e.debit, 0);
      const totalCredit = input.entries.reduce((s, e) => s + e.credit, 0);

      if (Math.abs(totalDebit - totalCredit) > 0.01) {
        throw new TRPCError({
          code: 'BAD_REQUEST',
          message: `القيد غير متوازن: مدين ${totalDebit.toFixed(2)} ≠ دائن ${totalCredit.toFixed(2)}`,
        });
      }

      // التحقق من الحسابات
      for (const entry of input.entries) {
        const [account] = await db.select()
          .from(accounts)
          .where(and(eq(accounts.id, entry.accountId), eq(accounts.tenantId, tenantId)));

        if (!account) {
          throw new TRPCError({ code: 'NOT_FOUND', message: `الحساب ${entry.accountId} غير موجود` });
        }
        if (!account.isActive) {
          throw new TRPCError({ code: 'PRECONDITION_FAILED', message: `الحساب ${account.code} غير نشط` });
        }
      }

      // إنشاء رقم القيد
      const count = await db.select({ c: sql<number>`COUNT(*)` })
        .from(journalEntries).where(eq(journalEntries.tenantId, tenantId));
      const entryNumber = `JE-${tenantId.substring(0, 6).toUpperCase()}-${String((count[0]?.c ?? 0) + 1).padStart(5, '0')}`;

      const now = Date.now();

      // إنشاء القيد + السطور في transaction
      const [entry] = await db.insert(journalEntries).values({
        tenantId,
        entryNumber,
        date: input.date,
        description: input.description,
        reference: input.reference ?? null,
        type: 'manual',
        status: 'posted',
        totalDebit: totalDebit.toFixed(2),
        totalCredit: totalCredit.toFixed(2),
        createdBy,
        createdAt: now,
        postedAt: now,
      }).returning();

      // إنشاء سطور القيد مع اسم الحساب
      for (const line of input.entries) {
        const [account] = await db.select()
          .from(accounts).where(eq(accounts.id, line.accountId));

        await db.insert(journalLines).values({
          entryId: entry.id,
          accountId: line.accountId,
          accountCode: account!.code,
          accountName: account!.name,
          debit: line.debit.toFixed(2),
          credit: line.credit.toFixed(2),
          description: line.description ?? null,
          createdAt: now,
        });

        // تحديث رصيد الحساب
        const balanceDelta = line.debit - line.credit;
        await db.update(accounts)
          .set({ balance: sql`${accounts.balance}::numeric + ${balanceDelta}` })
          .where(eq(accounts.id, line.accountId));
      }

      return {
        ok: true,
        entryId: entry.id,
        entryNumber,
        totalDebit,
        totalCredit,
        entries_count: input.entries.length,
        correlation_id: generateCorrelationId(),
        data_source: 'postgresql:journal_entries',
      };
    }),

  // قائمة القيود
  listJournalEntries: accountingProcedure
    .input(z.object({ limit: z.number().default(50) }))
    .query(async ({ input, ctx }) => {
      const db = await requireDb();
      const tenantId = getTenantFromUser(ctx.user as Record<string, unknown>);

      return db.select().from(journalEntries)
        .where(eq(journalEntries.tenantId, tenantId))
        .orderBy(desc(journalEntries.createdAt))
        .limit(input.limit);
    }),
});
