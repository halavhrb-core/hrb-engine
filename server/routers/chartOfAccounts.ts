/**
 * HRB Chart of Accounts Router
 * - هيكل هرمي متعدد المستويات
 * - عزل كامل حسب tenant_id
 * - منع حذف حساب عليه قيود
 * - قيد مزدوج: Debit = Credit
 * - دعم القالب السعودي (بموافقة صريحة)
 * - BLOCKED_CONNECTOR: يعمل بـ in-memory عند غياب PostgreSQL
 */

import { z } from 'zod';
import { router, protectedProcedure, publicProcedure } from '../_core/trpc';
import { getTenantFromUser, assertSameTenant } from '../_core/tenantGuard';
import { generateCorrelationId } from '../_core/errorHandler';
import { randomBytes } from 'crypto';

// ── Types ──────────────────────────────────────────────────────────────────
export type AccountType = 'asset' | 'liability' | 'equity' | 'revenue' | 'expense';
export type NormalBalance = 'debit' | 'credit';

export interface Account {
  id: string;
  account_code: string;
  name_ar: string;
  name_en: string;
  account_type: AccountType;
  parent_id: string | null;
  level: number;
  normal_balance: NormalBalance;
  currency: string;
  posting_allowed: boolean;
  is_active: boolean;
  cost_center_required: boolean;
  vat_code: string | null;
  zatca_mapping: string | null;
  tenant_id: string;
  created_by: string;
  created_at: number;
  updated_at: number;
  balance: number;
  journal_count: number;
}

// ── In-memory store (يُستبدل بـ PostgreSQL) ───────────────────────────────
const accountStore = new Map<string, Account>();
const journalStore: Array<{
  id: string;
  tenant_id: string;
  account_id: string;
  amount: number;
  type: 'debit' | 'credit';
  description: string;
  created_at: number;
}> = [];

function getAccountsByTenant(tenantId: string): Account[] {
  return Array.from(accountStore.values()).filter(a => a.tenant_id === tenantId);
}

function buildTree(accounts: Account[], parentId: string | null = null): Account[] {
  return accounts
    .filter(a => a.parent_id === parentId)
    .sort((a, b) => a.account_code.localeCompare(b.account_code))
    .map(a => ({ ...a, children: buildTree(accounts, a.id) } as Account & { children: Account[] }));
}

// ── Saudi Accounting Template ──────────────────────────────────────────────
const SAUDI_TEMPLATE: Omit<Account, 'id' | 'tenant_id' | 'created_by' | 'created_at' | 'updated_at' | 'balance' | 'journal_count'>[] = [
  // الأصول
  { account_code: '1000', name_ar: 'الأصول', name_en: 'Assets', account_type: 'asset', parent_id: null, level: 1, normal_balance: 'debit', currency: 'SAR', posting_allowed: false, is_active: true, cost_center_required: false, vat_code: null, zatca_mapping: null },
  { account_code: '1100', name_ar: 'الأصول المتداولة', name_en: 'Current Assets', account_type: 'asset', parent_id: '1000', level: 2, normal_balance: 'debit', currency: 'SAR', posting_allowed: false, is_active: true, cost_center_required: false, vat_code: null, zatca_mapping: null },
  { account_code: '1110', name_ar: 'النقدية وما يعادلها', name_en: 'Cash and Equivalents', account_type: 'asset', parent_id: '1100', level: 3, normal_balance: 'debit', currency: 'SAR', posting_allowed: true, is_active: true, cost_center_required: false, vat_code: null, zatca_mapping: 'CASH' },
  { account_code: '1120', name_ar: 'البنوك', name_en: 'Banks', account_type: 'asset', parent_id: '1100', level: 3, normal_balance: 'debit', currency: 'SAR', posting_allowed: true, is_active: true, cost_center_required: false, vat_code: null, zatca_mapping: 'BANK' },
  { account_code: '1130', name_ar: 'الذمم المدينة', name_en: 'Accounts Receivable', account_type: 'asset', parent_id: '1100', level: 3, normal_balance: 'debit', currency: 'SAR', posting_allowed: true, is_active: true, cost_center_required: false, vat_code: 'S', zatca_mapping: 'AR' },
  { account_code: '1140', name_ar: 'المخزون', name_en: 'Inventory', account_type: 'asset', parent_id: '1100', level: 3, normal_balance: 'debit', currency: 'SAR', posting_allowed: true, is_active: true, cost_center_required: true, vat_code: null, zatca_mapping: 'INV' },
  { account_code: '1200', name_ar: 'الأصول غير المتداولة', name_en: 'Non-Current Assets', account_type: 'asset', parent_id: '1000', level: 2, normal_balance: 'debit', currency: 'SAR', posting_allowed: false, is_active: true, cost_center_required: false, vat_code: null, zatca_mapping: null },
  { account_code: '1210', name_ar: 'الأصول الثابتة', name_en: 'Fixed Assets', account_type: 'asset', parent_id: '1200', level: 3, normal_balance: 'debit', currency: 'SAR', posting_allowed: true, is_active: true, cost_center_required: true, vat_code: null, zatca_mapping: 'FA' },
  // الخصوم
  { account_code: '2000', name_ar: 'الخصوم', name_en: 'Liabilities', account_type: 'liability', parent_id: null, level: 1, normal_balance: 'credit', currency: 'SAR', posting_allowed: false, is_active: true, cost_center_required: false, vat_code: null, zatca_mapping: null },
  { account_code: '2100', name_ar: 'الخصوم المتداولة', name_en: 'Current Liabilities', account_type: 'liability', parent_id: '2000', level: 2, normal_balance: 'credit', currency: 'SAR', posting_allowed: false, is_active: true, cost_center_required: false, vat_code: null, zatca_mapping: null },
  { account_code: '2110', name_ar: 'الذمم الدائنة', name_en: 'Accounts Payable', account_type: 'liability', parent_id: '2100', level: 3, normal_balance: 'credit', currency: 'SAR', posting_allowed: true, is_active: true, cost_center_required: false, vat_code: null, zatca_mapping: 'AP' },
  { account_code: '2120', name_ar: 'ضريبة القيمة المضافة المستحقة', name_en: 'VAT Payable', account_type: 'liability', parent_id: '2100', level: 3, normal_balance: 'credit', currency: 'SAR', posting_allowed: true, is_active: true, cost_center_required: false, vat_code: 'S', zatca_mapping: 'VAT_OUT' },
  // حقوق الملكية
  { account_code: '3000', name_ar: 'حقوق الملكية', name_en: 'Equity', account_type: 'equity', parent_id: null, level: 1, normal_balance: 'credit', currency: 'SAR', posting_allowed: false, is_active: true, cost_center_required: false, vat_code: null, zatca_mapping: null },
  { account_code: '3100', name_ar: 'رأس المال', name_en: 'Capital', account_type: 'equity', parent_id: '3000', level: 2, normal_balance: 'credit', currency: 'SAR', posting_allowed: true, is_active: true, cost_center_required: false, vat_code: null, zatca_mapping: 'CAPITAL' },
  { account_code: '3200', name_ar: 'الأرباح المحتجزة', name_en: 'Retained Earnings', account_type: 'equity', parent_id: '3000', level: 2, normal_balance: 'credit', currency: 'SAR', posting_allowed: true, is_active: true, cost_center_required: false, vat_code: null, zatca_mapping: 'RE' },
  // الإيرادات
  { account_code: '4000', name_ar: 'الإيرادات', name_en: 'Revenue', account_type: 'revenue', parent_id: null, level: 1, normal_balance: 'credit', currency: 'SAR', posting_allowed: false, is_active: true, cost_center_required: false, vat_code: null, zatca_mapping: null },
  { account_code: '4100', name_ar: 'إيرادات النقل', name_en: 'Transport Revenue', account_type: 'revenue', parent_id: '4000', level: 2, normal_balance: 'credit', currency: 'SAR', posting_allowed: true, is_active: true, cost_center_required: true, vat_code: 'S', zatca_mapping: 'REV_TRANSPORT' },
  { account_code: '4200', name_ar: 'إيرادات أخرى', name_en: 'Other Revenue', account_type: 'revenue', parent_id: '4000', level: 2, normal_balance: 'credit', currency: 'SAR', posting_allowed: true, is_active: true, cost_center_required: false, vat_code: 'S', zatca_mapping: 'REV_OTHER' },
  // المصروفات
  { account_code: '5000', name_ar: 'المصروفات', name_en: 'Expenses', account_type: 'expense', parent_id: null, level: 1, normal_balance: 'debit', currency: 'SAR', posting_allowed: false, is_active: true, cost_center_required: false, vat_code: null, zatca_mapping: null },
  { account_code: '5100', name_ar: 'تكاليف التشغيل', name_en: 'Operating Costs', account_type: 'expense', parent_id: '5000', level: 2, normal_balance: 'debit', currency: 'SAR', posting_allowed: false, is_active: true, cost_center_required: true, vat_code: null, zatca_mapping: null },
  { account_code: '5110', name_ar: 'مصروفات الوقود', name_en: 'Fuel Expenses', account_type: 'expense', parent_id: '5100', level: 3, normal_balance: 'debit', currency: 'SAR', posting_allowed: true, is_active: true, cost_center_required: true, vat_code: 'S', zatca_mapping: 'EXP_FUEL' },
  { account_code: '5120', name_ar: 'مصروفات الصيانة', name_en: 'Maintenance Expenses', account_type: 'expense', parent_id: '5100', level: 3, normal_balance: 'debit', currency: 'SAR', posting_allowed: true, is_active: true, cost_center_required: true, vat_code: 'S', zatca_mapping: 'EXP_MAINT' },
  { account_code: '5200', name_ar: 'مصروفات الرواتب', name_en: 'Salary Expenses', account_type: 'expense', parent_id: '5000', level: 2, normal_balance: 'debit', currency: 'SAR', posting_allowed: true, is_active: true, cost_center_required: true, vat_code: null, zatca_mapping: 'EXP_SALARY' },
  { account_code: '5300', name_ar: 'مصروفات إدارية', name_en: 'Admin Expenses', account_type: 'expense', parent_id: '5000', level: 2, normal_balance: 'debit', currency: 'SAR', posting_allowed: true, is_active: true, cost_center_required: false, vat_code: 'S', zatca_mapping: 'EXP_ADMIN' },
];

export const chartOfAccountsRouter = router({
  // قائمة الحسابات (شجرة)
  list: protectedProcedure
    .input(z.object({
      search: z.string().default(''),
      account_type: z.enum(['asset', 'liability', 'equity', 'revenue', 'expense', 'all']).default('all'),
      flat: z.boolean().default(false),
    }))
    .query(({ input, ctx }) => {
      const tenantId = getTenantFromUser(ctx.user as Record<string, unknown>);
      let accounts = getAccountsByTenant(tenantId);

      if (input.search) {
        const q = input.search.toLowerCase();
        accounts = accounts.filter(a =>
          a.name_ar.includes(q) || a.name_en.toLowerCase().includes(q) || a.account_code.includes(q)
        );
      }
      if (input.account_type !== 'all') {
        accounts = accounts.filter(a => a.account_type === input.account_type);
      }

      if (input.flat) return accounts.sort((a, b) => a.account_code.localeCompare(b.account_code));
      return buildTree(accounts);
    }),

  // إضافة حساب
  create: protectedProcedure
    .input(z.object({
      account_code: z.string().min(1).max(20),
      name_ar: z.string().min(1).max(200),
      name_en: z.string().min(1).max(200),
      account_type: z.enum(['asset', 'liability', 'equity', 'revenue', 'expense']),
      parent_id: z.string().nullable().default(null),
      normal_balance: z.enum(['debit', 'credit']),
      currency: z.string().default('SAR'),
      posting_allowed: z.boolean().default(true),
      cost_center_required: z.boolean().default(false),
      vat_code: z.string().nullable().default(null),
      zatca_mapping: z.string().nullable().default(null),
    }))
    .mutation(({ input, ctx }) => {
      const tenantId = getTenantFromUser(ctx.user as Record<string, unknown>);
      const createdBy = String(ctx.user?.id ?? 'unknown');

      // التحقق من عدم تكرار الكود
      const existing = getAccountsByTenant(tenantId).find(a => a.account_code === input.account_code);
      if (existing) throw new Error(`كود الحساب ${input.account_code} موجود مسبقاً`);

      // حساب المستوى
      let level = 1;
      if (input.parent_id) {
        const parent = accountStore.get(input.parent_id);
        if (parent) {
          assertSameTenant(ctx.user as Record<string, unknown>, parent.tenant_id, 'create-account');
          level = parent.level + 1;
        }
      }

      const account: Account = {
        id: randomBytes(8).toString('hex'),
        ...input,
        parent_id: input.parent_id,
        level,
        tenant_id: tenantId,
        created_by: createdBy,
        created_at: Date.now(),
        updated_at: Date.now(),
        balance: 0,
        journal_count: 0,
        is_active: true,
      };

      accountStore.set(account.id, account);
      return account;
    }),

  // تعديل حساب
  update: protectedProcedure
    .input(z.object({
      id: z.string(),
      name_ar: z.string().min(1).max(200).optional(),
      name_en: z.string().min(1).max(200).optional(),
      posting_allowed: z.boolean().optional(),
      cost_center_required: z.boolean().optional(),
      vat_code: z.string().nullable().optional(),
      zatca_mapping: z.string().nullable().optional(),
    }))
    .mutation(({ input, ctx }) => {
      const account = accountStore.get(input.id);
      if (!account) throw new Error('الحساب غير موجود');
      assertSameTenant(ctx.user as Record<string, unknown>, account.tenant_id, 'update-account');

      Object.assign(account, { ...input, updated_at: Date.now() });
      return account;
    }),

  // أرشفة حساب (لا حذف)
  archive: protectedProcedure
    .input(z.object({ id: z.string() }))
    .mutation(({ input, ctx }) => {
      const account = accountStore.get(input.id);
      if (!account) throw new Error('الحساب غير موجود');
      assertSameTenant(ctx.user as Record<string, unknown>, account.tenant_id, 'archive-account');

      // منع أرشفة حساب عليه قيود
      const hasJournals = journalStore.some(j => j.account_id === input.id);
      if (hasJournals) {
        throw new Error('لا يمكن أرشفة حساب عليه قيود — استخدم تعطيل الترحيل بدلاً من ذلك');
      }

      account.is_active = false;
      account.updated_at = Date.now();
      return { ok: true };
    }),

  // تهيئة القالب السعودي (بموافقة صريحة)
  initSaudiTemplate: protectedProcedure
    .input(z.object({
      confirmed: z.boolean(),
      preview: z.boolean().default(false),
    }))
    .mutation(({ input, ctx }) => {
      const tenantId = getTenantFromUser(ctx.user as Record<string, unknown>);
      const createdBy = String(ctx.user?.id ?? 'unknown');

      if (input.preview) {
        return { preview: SAUDI_TEMPLATE, count: SAUDI_TEMPLATE.length };
      }

      if (!input.confirmed) {
        throw new Error('يجب تأكيد تهيئة القالب السعودي');
      }

      // التحقق من عدم وجود حسابات مسبقاً
      const existing = getAccountsByTenant(tenantId);
      if (existing.length > 0) {
        throw new Error(`يوجد ${existing.length} حساب مسبقاً — لا يمكن تهيئة القالب فوق حسابات موجودة`);
      }

      // إنشاء الحسابات مع إعادة ربط parent_id بالـ id الحقيقي
      const codeToId = new Map<string, string>();
      const now = Date.now();

      for (const tmpl of SAUDI_TEMPLATE) {
        const id = randomBytes(8).toString('hex');
        codeToId.set(tmpl.account_code, id);

        const parentId = tmpl.parent_id ? codeToId.get(tmpl.parent_id) ?? null : null;

        const account: Account = {
          id,
          ...tmpl,
          parent_id: parentId,
          tenant_id: tenantId,
          created_by: createdBy,
          created_at: now,
          updated_at: now,
          balance: 0,
          journal_count: 0,
          is_active: true,
        };
        accountStore.set(id, account);
      }

      return {
        ok: true,
        count: SAUDI_TEMPLATE.length,
        correlation_id: generateCorrelationId(),
        message: `تم تهيئة ${SAUDI_TEMPLATE.length} حساباً بنجاح`,
      };
    }),

  // ميزان المراجعة
  trialBalance: protectedProcedure.query(({ ctx }) => {
    const tenantId = getTenantFromUser(ctx.user as Record<string, unknown>);
    const accounts = getAccountsByTenant(tenantId).filter(a => a.posting_allowed && a.is_active);

    const totalDebit = accounts.reduce((sum, a) => sum + (a.normal_balance === 'debit' ? a.balance : 0), 0);
    const totalCredit = accounts.reduce((sum, a) => sum + (a.normal_balance === 'credit' ? a.balance : 0), 0);
    const isBalanced = Math.abs(totalDebit - totalCredit) < 0.01;

    return {
      accounts: accounts.map(a => ({
        account_code: a.account_code,
        name_ar: a.name_ar,
        debit: a.normal_balance === 'debit' ? a.balance : 0,
        credit: a.normal_balance === 'credit' ? a.balance : 0,
      })),
      totalDebit,
      totalCredit,
      isBalanced,
      difference: totalDebit - totalCredit,
    };
  }),

  // إنشاء قيد محاسبي (يتحقق من التوازن)
  createJournalEntry: protectedProcedure
    .input(z.object({
      description: z.string().min(1).max(500),
      entries: z.array(z.object({
        account_id: z.string(),
        type: z.enum(['debit', 'credit']),
        amount: z.number().positive(),
      })).min(2),
    }))
    .mutation(({ input, ctx }) => {
      const tenantId = getTenantFromUser(ctx.user as Record<string, unknown>);

      // التحقق من التوازن
      const totalDebit = input.entries.filter(e => e.type === 'debit').reduce((s, e) => s + e.amount, 0);
      const totalCredit = input.entries.filter(e => e.type === 'credit').reduce((s, e) => s + e.amount, 0);

      if (Math.abs(totalDebit - totalCredit) > 0.01) {
        throw new Error(`القيد غير متوازن: مدين ${totalDebit} ≠ دائن ${totalCredit}`);
      }

      // التحقق من الحسابات
      for (const entry of input.entries) {
        const account = accountStore.get(entry.account_id);
        if (!account) throw new Error(`الحساب ${entry.account_id} غير موجود`);
        assertSameTenant(ctx.user as Record<string, unknown>, account.tenant_id, 'journal-entry');
        if (!account.posting_allowed) throw new Error(`الحساب ${account.account_code} لا يقبل الترحيل`);
        if (!account.is_active) throw new Error(`الحساب ${account.account_code} غير نشط`);
      }

      // تطبيق القيد
      const now = Date.now();
      for (const entry of input.entries) {
        const account = accountStore.get(entry.account_id)!;
        if (entry.type === account.normal_balance) {
          account.balance += entry.amount;
        } else {
          account.balance -= entry.amount;
        }
        account.journal_count++;
        journalStore.push({
          id: randomBytes(8).toString('hex'),
          tenant_id: tenantId,
          account_id: entry.account_id,
          amount: entry.amount,
          type: entry.type,
          description: input.description,
          created_at: now,
        });
      }

      return {
        ok: true,
        totalDebit,
        totalCredit,
        entries_count: input.entries.length,
        correlation_id: generateCorrelationId(),
      };
    }),
});
