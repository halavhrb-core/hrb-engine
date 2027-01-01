import { LedgerWorkAgentPanel } from "@/components/work-agents/WorkAgentPanels";
import { useState, useMemo } from 'react';
import { trpc } from '@/lib/trpc';
import { useNavigate } from 'react-router-dom';
import {
  BookOpen, Plus, FileText, TrendingUp, TrendingDown,
  DollarSign, AlertCircle, ArrowLeft, Building2, Fuel,
  Search, Filter, BarChart2, Brain, Download
} from 'lucide-react';
import { RevenueExpenseChart, NetProfitChart } from './AccountingCharts';
import { ExportButtons } from './AccountingExport';
import { AccountingAIUpload } from './AccountingAIUpload';
import { ACCOUNTING_DECISION_GATES } from '@shared/accounting-decision-gates';

export type AccountingView = 'home' | 'journal' | 'new-entry' | 'ledger' | 'expenses-inventory' | 'expenses-admin' | 'new-expense' | 'accounts' | 'charts';

type AccountingSectorProps = {
  initialView?: AccountingView;
};

export default function AccountingSector({ initialView = 'home' }: AccountingSectorProps) {
  const navigate = useNavigate();
  const [view, setView] = useState<AccountingView>(initialView);
  const [expenseType, setExpenseType] = useState<'inventory' | 'admin' | 'operational'>('inventory');

  // فلاتر القيود
  const [filterSearch, setFilterSearch] = useState('');
  const [filterDateFrom, setFilterDateFrom] = useState('');
  const [filterDateTo, setFilterDateTo] = useState('');
  const [filterStatus, setFilterStatus] = useState<'all' | 'draft' | 'posted'>('all');
  const [filterAmountMin, setFilterAmountMin] = useState('');
  const [filterAmountMax, setFilterAmountMax] = useState('');
  const [showFilters, setShowFilters] = useState(false);

  // نموذج القيد
  const [entryForm, setEntryForm] = useState({
    date: new Date().toISOString().split('T')[0],
    description: '',
    reference: '',
    type: 'manual' as 'manual' | 'expense' | 'inventory' | 'auto',
    lines: [
      { accountId: 0, accountCode: '', accountName: '', debit: 0, credit: 0, description: '' },
      { accountId: 0, accountCode: '', accountName: '', debit: 0, credit: 0, description: '' },
    ]
  });

  // نموذج المصروف
  const [expenseForm, setExpenseForm] = useState({
    categoryId: 0, categoryName: '', type: 'inventory' as 'inventory' | 'admin' | 'operational',
    amount: '', description: '', date: new Date().toISOString().split('T')[0], vendor: '', reference: '',
  });

  // Queries
  const summary = trpc.accounting.getFinancialSummary.useQuery();
  const journalEntries = trpc.accounting.getJournalEntries.useQuery({ limit: 20 });
  const accounts = trpc.accounting.getAccounts.useQuery();
  const ledger = trpc.accounting.getLedger.useQuery({});
  const expenses = trpc.accounting.getExpenses.useQuery({});
  const inventoryExpenses = trpc.accounting.getExpenses.useQuery({ type: 'inventory' });
  const adminExpenses = trpc.accounting.getExpenses.useQuery({ type: 'admin' });
  const categories = trpc.accounting.getExpenseCategories.useQuery();
  const monthlyData = trpc.accounting.getMonthlySummary.useQuery();
  const filteredEntries = trpc.accounting.getFilteredEntries.useQuery({
    search: filterSearch || undefined,
    dateFrom: filterDateFrom || undefined,
    dateTo: filterDateTo || undefined,
    status: filterStatus,
    amountMin: filterAmountMin ? Number(filterAmountMin) : undefined,
    amountMax: filterAmountMax ? Number(filterAmountMax) : undefined,
    limit: 50,
  });

  // Mutations
  const createEntry = trpc.accounting.createJournalEntry.useMutation({
    onSuccess: () => { journalEntries.refetch(); summary.refetch(); setView('journal'); resetEntryForm(); },
    onError: (e) => alert(e.message),
  });
  const approveEntry = trpc.accounting.approveJournalEntry.useMutation({
    onSuccess: () => { journalEntries.refetch(); filteredEntries.refetch(); },
    onError: (e) => alert(e.message),
  });
  const postEntry = trpc.accounting.postJournalEntry.useMutation({
    onSuccess: () => { journalEntries.refetch(); summary.refetch(); filteredEntries.refetch(); ledger.refetch(); },
    onError: (e) => alert(e.message),
  });
  const createExpense = trpc.accounting.createExpense.useMutation({
    onSuccess: () => {
      expenses.refetch(); inventoryExpenses.refetch(); adminExpenses.refetch(); summary.refetch();
      setView(expenseType === 'inventory' ? 'expenses-inventory' : 'expenses-admin');
    },
    onError: (e) => alert(e.message),
  });

  const resetEntryForm = () => setEntryForm({
    date: new Date().toISOString().split('T')[0], description: '', reference: '', type: 'manual',
    lines: [
      { accountId: 0, accountCode: '', accountName: '', debit: 0, credit: 0, description: '' },
      { accountId: 0, accountCode: '', accountName: '', debit: 0, credit: 0, description: '' },
    ]
  });

  const fmt = (n: number) => n.toLocaleString('ar-SA', { minimumFractionDigits: 0 }) + ' ر.س';
  const totalDebit = entryForm.lines.reduce((s, l) => s + (Number(l.debit) || 0), 0);
  const totalCredit = entryForm.lines.reduce((s, l) => s + (Number(l.credit) || 0), 0);
  const isBalanced = Math.abs(totalDebit - totalCredit) < 0.01 && totalDebit > 0;

  // معالجة نتائج الذكاء الاصطناعي
  const handleAIEntries = (entries: any[]) => {
    if (!entries.length) return;
    const first = entries[0];
    setEntryForm(f => ({
      ...f,
      description: first.description,
      type: first.type === 'revenue' ? 'manual' : 'expense',
    }));
    setView('new-entry');
  };

  // ── HOME ──
  if (view === 'home') {
    const s = summary.data;
    const monthly = monthlyData.data ?? [];
    return (
      <div className="min-h-screen bg-gray-50 pb-20" dir="rtl">
        <div className="bg-white border-b px-4 py-3 flex items-center gap-3 sticky top-0 z-10">
          <button onClick={() => navigate('/hub')} className="p-2 rounded-lg hover:bg-gray-100">
            <ArrowLeft className="w-5 h-5" />
          </button>
          <div className="flex-1">
            <h1 className="font-bold text-gray-900">المحاسبة والمالية</h1>
            <p className="text-xs text-gray-500">القيود اليومية · دفتر الأستاذ · المصروفات</p>
          </div>
          <AccountingAIUpload onEntriesReady={handleAIEntries} />
        </div>

        <section className="mx-4 mt-4 rounded-2xl border border-blue-200 bg-blue-50 p-4" aria-label="بوابات القرار المحاسبي">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="font-bold text-blue-950">قرار محاسبي محكوم</h2>
              <p className="mt-1 text-xs leading-5 text-blue-800">لا يتحول اقتراح أو استيراد أو إدخال يدوي إلى رصيد أو تقرير حتى يمر بالتوازن والاعتماد المستقل والترحيل.</p>
            </div>
            <span className="rounded-full bg-white px-2 py-1 text-[11px] font-semibold text-blue-700">4 بوابات</span>
          </div>
          <div className="mt-3 grid grid-cols-2 gap-2">
            {ACCOUNTING_DECISION_GATES.map((gate, index) => (
              <div key={gate.stage} className="rounded-xl border border-blue-100 bg-white p-2.5">
                <p className="text-[11px] font-bold text-blue-700">{index + 1}. {gate.title}</p>
                <p className="mt-1 text-[10px] leading-4 text-slate-600">{gate.description}</p>
              </div>
            ))}
          </div>
          <div className="mt-3 rounded-xl bg-white/70 px-3 py-2 text-[11px] leading-5 text-slate-700">
            <strong>الاستيراد والنسخ:</strong> لا يبدأ استيراد مالي مباشر من Excel أو Google Drive أو جهاز آخر قبل ربط موثق ومطابقة أعمدة ومراجعة مسودة. النسخ المحلي متاح عبر حزمة الاسترداد؛ النسخ السحابي يظهر «غير مرتبط» حتى نجاح التفويض.
          </div>
        </section>

        <button type="button" onClick={() => navigate('/accounting/banks')}
          className="mx-4 mt-4 flex w-[calc(100%-2rem)] items-center gap-3 rounded-2xl border border-indigo-200 bg-indigo-50 p-4 text-right text-indigo-950">
          <Search className="h-6 w-6 shrink-0 text-indigo-700" />
          <span><strong className="block">المحقق المالي</strong>
            <span className="mt-1 block text-xs text-indigo-800">مراجعة كشف البنك ومقارنة التحصيلات بالفواتير</span>
          </span>
        </button>

        <LedgerWorkAgentPanel />

        {/* KPIs */}
        <div className="p-4 grid grid-cols-2 gap-3">
          {[
            { label: 'الإيرادات', value: fmt(s?.totalRevenue ?? 0), color: 'bg-green-50 border-green-200', textColor: 'text-green-800', iconColor: 'text-green-600', Icon: TrendingUp },
            { label: 'المصروفات', value: fmt(s?.totalExpenses ?? 0), color: 'bg-red-50 border-red-200', textColor: 'text-red-800', iconColor: 'text-red-600', Icon: TrendingDown },
            { label: 'صافي الربح', value: fmt(s?.netProfit ?? 0), color: 'bg-blue-50 border-blue-200', textColor: 'text-blue-800', iconColor: 'text-blue-600', Icon: DollarSign },
            { label: 'قيود معلقة', value: String(s?.pendingEntries ?? 0), color: 'bg-orange-50 border-orange-200', textColor: 'text-orange-800', iconColor: 'text-orange-600', Icon: AlertCircle },
          ].map(item => (
            <div key={item.label} className={`${item.color} border rounded-xl p-3`}>
              <div className="flex items-center gap-2 mb-1">
                <item.Icon className={`w-4 h-4 ${item.iconColor}`} />
                <span className={`text-xs font-medium ${item.iconColor}`}>{item.label}</span>
              </div>
              <p className={`text-lg font-bold ${item.textColor}`}>{item.value}</p>
            </div>
          ))}
        </div>

        {/* رسم بياني مصغّر */}
        {monthly.length > 0 && (
          <div className="px-4 mb-4">
            <div className="bg-white rounded-xl border p-4">
              <div className="flex items-center justify-between mb-3">
                <h3 className="font-bold text-gray-800 text-sm">الأداء المالي</h3>
                <button onClick={() => setView('charts')} className="text-xs text-blue-600 flex items-center gap-1">
                  <BarChart2 className="w-3 h-3" /> عرض كامل
                </button>
              </div>
              <RevenueExpenseChart data={monthly} />
            </div>
          </div>
        )}

        {/* أزرار سريعة */}
        <div className="px-4 mb-4 flex gap-2">
          <button onClick={() => setView('new-entry')}
            className="flex-1 bg-blue-600 text-white rounded-xl py-3 font-bold flex items-center justify-center gap-2 active:scale-95 transition-transform">
            <Plus className="w-5 h-5" /> قيد جديد
          </button>
          <ExportButtons
            ledgerData={ledger.data ?? []}
            journalData={journalEntries.data ?? []}
            expensesData={expenses.data ?? []}
            summary={summary.data}
          />
        </div>

        {/* بطاقات التنقل */}
        <div className="px-4 grid grid-cols-2 gap-3">
          {[
            { Icon: FileText, label: 'القيود اليومية', sub: `${journalEntries.data?.length ?? 0} قيد`, color: 'bg-purple-50 border-purple-200', iconColor: 'text-purple-600', view: 'journal' as AccountingView },
            { Icon: BookOpen, label: 'دفتر الأستاذ', sub: 'معاينة آخر 100 سطر وتصدير فترة', color: 'bg-indigo-50 border-indigo-200', iconColor: 'text-indigo-600', view: 'ledger' as AccountingView },
            { Icon: Fuel, label: 'مصروفات المخزون', sub: 'وقود · صيانة · قطع غيار', color: 'bg-orange-50 border-orange-200', iconColor: 'text-orange-600', view: 'expenses-inventory' as AccountingView },
            { Icon: Building2, label: 'المصاريف الإدارية', sub: 'رواتب · إيجار · مكتبية', color: 'bg-teal-50 border-teal-200', iconColor: 'text-teal-600', view: 'expenses-admin' as AccountingView },
            { Icon: BarChart2, label: 'الرسوم البيانية', sub: 'إيرادات · مصروفات · ربح', color: 'bg-pink-50 border-pink-200', iconColor: 'text-pink-600', view: 'charts' as AccountingView },
            { Icon: DollarSign, label: 'دليل الحسابات', sub: `${accounts.data?.length ?? 0} حساب`, color: 'bg-gray-50 border-gray-200', iconColor: 'text-gray-600', view: 'accounts' as AccountingView },
          ].map(item => (
            <button key={item.label} onClick={() => setView(item.view)}
              className={`${item.color} border rounded-xl p-4 text-right active:scale-95 transition-transform`}>
              <item.Icon className={`w-8 h-8 ${item.iconColor} mb-2`} />
              <p className="font-bold text-gray-800 text-sm">{item.label}</p>
              <p className="text-xs text-gray-500 mt-1">{item.sub}</p>
            </button>
          ))}
        </div>
      </div>
    );
  }

  // ── CHARTS ──
  if (view === 'charts') {
    const monthly = monthlyData.data ?? [];
    return (
      <div className="min-h-screen bg-gray-50 pb-20" dir="rtl">
        <div className="bg-white border-b px-4 py-3 flex items-center gap-3 sticky top-0 z-10">
          <button onClick={() => setView('home')} className="p-2 rounded-lg hover:bg-gray-100"><ArrowLeft className="w-5 h-5" /></button>
          <h1 className="font-bold text-gray-900">الرسوم البيانية المالية</h1>
          <div className="mr-auto">
            <ExportButtons ledgerData={ledger.data ?? []} journalData={journalEntries.data ?? []} expensesData={expenses.data ?? []} summary={summary.data} />
          </div>
        </div>
        <div className="p-4 space-y-4">
          {/* ملخص سريع */}
          <div className="grid grid-cols-3 gap-2">
            {[
              { label: 'الإيرادات', value: summary.data?.totalRevenue ?? 0, color: 'text-green-700', bg: 'bg-green-50' },
              { label: 'المصروفات', value: summary.data?.totalExpenses ?? 0, color: 'text-red-700', bg: 'bg-red-50' },
              { label: 'صافي الربح', value: summary.data?.netProfit ?? 0, color: 'text-blue-700', bg: 'bg-blue-50' },
            ].map(item => (
              <div key={item.label} className={`${item.bg} rounded-xl p-3 text-center`}>
                <p className="text-xs text-gray-500">{item.label}</p>
                <p className={`text-sm font-bold ${item.color} mt-1`}>{(item.value / 1000).toFixed(0)}k</p>
              </div>
            ))}
          </div>
          <RevenueExpenseChart data={monthly} />
          <NetProfitChart data={monthly} />
          {/* جدول الأشهر */}
          <div className="bg-white rounded-xl border overflow-hidden">
            <div className="px-4 py-3 border-b bg-gray-50">
              <h3 className="font-bold text-sm text-gray-800">تفاصيل الأشهر</h3>
            </div>
            {monthly.map((m, idx) => (
              <div key={idx} className="px-4 py-3 border-b last:border-0 flex items-center justify-between">
                <span className="text-sm text-gray-700 font-medium">{m.month}</span>
                <div className="flex gap-4 text-xs">
                  <span className="text-green-600">{m.revenue.toLocaleString()} ↑</span>
                  <span className="text-red-600">{m.expenses.toLocaleString()} ↓</span>
                  <span className={`font-bold ${(m.revenue - m.expenses) >= 0 ? 'text-blue-600' : 'text-red-700'}`}>
                    {(m.revenue - m.expenses).toLocaleString()}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  // ── JOURNAL (مع فلاتر متقدمة) ──
  if (view === 'journal') {
    const data = filteredEntries.data ?? journalEntries.data ?? [];
    return (
      <div className="min-h-screen bg-gray-50 pb-20" dir="rtl">
        <div className="bg-white border-b px-4 py-3 flex items-center gap-3 sticky top-0 z-10">
          <button onClick={() => setView('home')} className="p-2 rounded-lg hover:bg-gray-100"><ArrowLeft className="w-5 h-5" /></button>
          <h1 className="font-bold text-gray-900 flex-1">القيود اليومية</h1>
          <button onClick={() => setShowFilters(!showFilters)} className={`p-2 rounded-lg ${showFilters ? 'bg-blue-100 text-blue-600' : 'hover:bg-gray-100'}`}>
            <Filter className="w-4 h-4" />
          </button>
          <button onClick={() => setView('new-entry')} className="bg-blue-600 text-white rounded-lg px-3 py-1.5 text-sm flex items-center gap-1">
            <Plus className="w-4 h-4" /> جديد
          </button>
        </div>

        {/* شريط البحث */}
        <div className="px-4 pt-3">
          <div className="relative">
            <Search className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
            <input type="text" value={filterSearch} onChange={e => setFilterSearch(e.target.value)}
              placeholder="بحث في القيود..."
              className="w-full border rounded-xl pr-9 pl-3 py-2 text-sm" />
          </div>
        </div>

        {/* فلاتر متقدمة */}
        {showFilters && (
          <div className="px-4 pt-3 bg-white border-b pb-3">
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="text-xs text-gray-500 block mb-1">من تاريخ</label>
                <input type="date" value={filterDateFrom} onChange={e => setFilterDateFrom(e.target.value)} className="w-full border rounded-lg px-2 py-1.5 text-xs" />
              </div>
              <div>
                <label className="text-xs text-gray-500 block mb-1">إلى تاريخ</label>
                <input type="date" value={filterDateTo} onChange={e => setFilterDateTo(e.target.value)} className="w-full border rounded-lg px-2 py-1.5 text-xs" />
              </div>
              <div>
                <label className="text-xs text-gray-500 block mb-1">الحالة</label>
                <select value={filterStatus} onChange={e => setFilterStatus(e.target.value as any)} className="w-full border rounded-lg px-2 py-1.5 text-xs">
                  <option value="all">الكل</option>
                  <option value="posted">مرحّل</option>
                  <option value="draft">مسودة</option>
                </select>
              </div>
              <div>
                <label className="text-xs text-gray-500 block mb-1">الحد الأدنى (ر.س)</label>
                <input type="number" value={filterAmountMin} onChange={e => setFilterAmountMin(e.target.value)} placeholder="0" className="w-full border rounded-lg px-2 py-1.5 text-xs" />
              </div>
            </div>
            <button onClick={() => { setFilterSearch(''); setFilterDateFrom(''); setFilterDateTo(''); setFilterStatus('all'); setFilterAmountMin(''); setFilterAmountMax(''); }}
              className="mt-2 text-xs text-red-500 hover:text-red-700">
              مسح الفلاتر
            </button>
          </div>
        )}

        <div className="p-4 space-y-3">
          {data.map((entry: any) => (
            <div key={entry.id} className="bg-white rounded-xl border p-4">
              <div className="flex items-start justify-between">
                <div>
                  <p className="font-bold text-sm text-gray-900">{entry.entry_number}</p>
                  <p className="text-xs text-gray-500 mt-0.5">{entry.description}</p>
                  <p className="text-xs text-gray-400 mt-1">{entry.date}</p>
                </div>
                <div className="text-left">
                  <span className={`text-xs px-2 py-1 rounded-full font-medium ${entry.status === 'posted' ? 'bg-green-100 text-green-700' : 'bg-yellow-100 text-yellow-700'}`}>
                    {entry.status === 'posted' ? '✓ مرحّل' : entry.approved_by ? '✓ معتمد بانتظار الترحيل' : '⏳ مسودة غير مؤثرة'}
                  </span>
                  <p className="text-sm font-bold text-blue-700 mt-2">{Number(entry.total_debit).toLocaleString()} ر.س</p>
                </div>
              </div>
              {entry.status === 'draft' && (
                entry.approved_by ? (
                  <button onClick={() => postEntry.mutate({ id: entry.id })}
                    className="mt-3 w-full bg-green-600 text-white rounded-lg py-2 text-sm font-medium">
                    ترحيل القيد المعتمد
                  </button>
                ) : (
                  <div className="mt-3 space-y-2">
                    <button onClick={() => approveEntry.mutate({ id: entry.id })}
                      className="w-full bg-amber-600 text-white rounded-lg py-2 text-sm font-medium">
                      اعتماد القيد
                    </button>
                    <p className="text-[11px] text-amber-700 text-center">يتطلب الاعتماد مستخدماً مختلفاً عن منشئ القيد.</p>
                  </div>
                )
              )}
            </div>
          ))}
          {!data.length && (
            <div className="text-center py-12 text-gray-400">
              <FileText className="w-12 h-12 mx-auto mb-3 opacity-30" />
              <p>لا توجد قيود</p>
            </div>
          )}
        </div>
      </div>
    );
  }

  // ── NEW JOURNAL ENTRY ──
  if (view === 'new-entry') {
    return (
      <div className="min-h-screen bg-gray-50 pb-20" dir="rtl">
        <div className="bg-white border-b px-4 py-3 flex items-center gap-3 sticky top-0 z-10">
          <button onClick={() => setView('home')} className="p-2 rounded-lg hover:bg-gray-100"><ArrowLeft className="w-5 h-5" /></button>
          <div className="flex-1">
            <h1 className="font-bold text-gray-900">قيد جديد</h1>
            <p className="text-xs text-gray-500">القيد المزدوج — مدين = دائن</p>
          </div>
          <AccountingAIUpload onEntriesReady={handleAIEntries} />
        </div>
        <div className="p-4 space-y-4">
          <div className="bg-white rounded-xl border p-4 space-y-3">
            <div>
              <label className="text-xs font-medium text-gray-600 block mb-1">التاريخ</label>
              <input type="date" value={entryForm.date} onChange={e => setEntryForm(f => ({ ...f, date: e.target.value }))} className="w-full border rounded-lg px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="text-xs font-medium text-gray-600 block mb-1">البيان *</label>
              <input type="text" value={entryForm.description} placeholder="وصف القيد..." onChange={e => setEntryForm(f => ({ ...f, description: e.target.value }))} className="w-full border rounded-lg px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="text-xs font-medium text-gray-600 block mb-1">المرجع</label>
              <input type="text" value={entryForm.reference} placeholder="رقم الفاتورة..." onChange={e => setEntryForm(f => ({ ...f, reference: e.target.value }))} className="w-full border rounded-lg px-3 py-2 text-sm" />
            </div>
          </div>

          <div className="bg-white rounded-xl border p-4">
            <div className="flex items-center justify-between mb-3">
              <h3 className="font-bold text-sm text-gray-800">سطور القيد</h3>
              <div className={`text-xs px-2 py-1 rounded-full font-medium ${isBalanced ? 'bg-green-100 text-green-700' : 'bg-red-100 text-red-700'}`}>
                {isBalanced ? '✓ متوازن' : `فرق: ${Math.abs(totalDebit - totalCredit).toFixed(2)}`}
              </div>
            </div>
            <div className="grid grid-cols-12 gap-1 text-xs font-medium text-gray-500 mb-2 px-1">
              <div className="col-span-5">الحساب</div>
              <div className="col-span-3 text-center">مدين</div>
              <div className="col-span-3 text-center">دائن</div>
              <div className="col-span-1"></div>
            </div>
            {entryForm.lines.map((line, idx) => (
              <div key={idx} className="grid grid-cols-12 gap-1 mb-2 items-center">
                <div className="col-span-5">
                  <select value={line.accountId}
                    onChange={e => {
                      const acc = accounts.data?.find((a: any) => a.id === Number(e.target.value));
                      const newLines = [...entryForm.lines];
                      newLines[idx] = { ...newLines[idx], accountId: Number(e.target.value), accountCode: (acc as any)?.code ?? '', accountName: (acc as any)?.name ?? '' };
                      setEntryForm(f => ({ ...f, lines: newLines }));
                    }}
                    className="w-full border rounded px-1 py-1.5 text-xs">
                    <option value={0}>اختر حساباً</option>
                    {accounts.data?.map((a: any) => <option key={a.id} value={a.id}>{a.code} - {a.name}</option>)}
                  </select>
                </div>
                <div className="col-span-3">
                  <input type="number" min={0} value={line.debit || ''}
                    onChange={e => { const nl = [...entryForm.lines]; nl[idx] = { ...nl[idx], debit: Number(e.target.value) || 0, credit: 0 }; setEntryForm(f => ({ ...f, lines: nl })); }}
                    className="w-full border rounded px-1 py-1.5 text-xs text-center" placeholder="0" />
                </div>
                <div className="col-span-3">
                  <input type="number" min={0} value={line.credit || ''}
                    onChange={e => { const nl = [...entryForm.lines]; nl[idx] = { ...nl[idx], credit: Number(e.target.value) || 0, debit: 0 }; setEntryForm(f => ({ ...f, lines: nl })); }}
                    className="w-full border rounded px-1 py-1.5 text-xs text-center" placeholder="0" />
                </div>
                <div className="col-span-1 flex justify-center">
                  {entryForm.lines.length > 2 && (
                    <button onClick={() => setEntryForm(f => ({ ...f, lines: f.lines.filter((_, i) => i !== idx) }))} className="text-red-400 hover:text-red-600 text-lg leading-none">×</button>
                  )}
                </div>
              </div>
            ))}
            <div className="grid grid-cols-12 gap-1 mt-3 pt-3 border-t text-sm font-bold">
              <div className="col-span-5 text-gray-700">الإجمالي</div>
              <div className="col-span-3 text-center text-blue-700">{totalDebit.toLocaleString()}</div>
              <div className="col-span-3 text-center text-green-700">{totalCredit.toLocaleString()}</div>
              <div className="col-span-1"></div>
            </div>
            <button onClick={() => setEntryForm(f => ({ ...f, lines: [...f.lines, { accountId: 0, accountCode: '', accountName: '', debit: 0, credit: 0, description: '' }] }))}
              className="mt-3 w-full border-2 border-dashed border-gray-300 rounded-lg py-2 text-sm text-gray-500 hover:border-blue-400 hover:text-blue-600 transition-colors">
              + إضافة سطر
            </button>
          </div>

          <button
            onClick={() => {
              if (!entryForm.description) return alert('أدخل البيان');
              if (!isBalanced) return alert('القيد غير متوازن');
              createEntry.mutate({ date: entryForm.date, description: entryForm.description, reference: entryForm.reference || undefined, type: entryForm.type, lines: entryForm.lines.filter(l => l.accountId > 0) });
            }}
            disabled={createEntry.isPending || !isBalanced}
            className="w-full bg-blue-600 disabled:bg-gray-300 text-white rounded-xl py-3 font-bold active:scale-95 transition-transform">
            {createEntry.isPending ? 'جاري الحفظ...' : 'حفظ القيد'}
          </button>
        </div>
      </div>
    );
  }

  // ── LEDGER ──
  if (view === 'ledger') {
    return (
      <div className="min-h-screen bg-gray-50 pb-20" dir="rtl">
        <div className="bg-white border-b px-4 py-3 flex items-center gap-3 sticky top-0 z-10">
          <button onClick={() => setView('home')} className="p-2 rounded-lg hover:bg-gray-100"><ArrowLeft className="w-5 h-5" /></button>
          <h1 className="font-bold text-gray-900 flex-1">دفتر الأستاذ</h1>
          <ExportButtons ledgerData={ledger.data ?? []} journalData={journalEntries.data ?? []} expensesData={expenses.data ?? []} summary={summary.data} />
        </div>
        <div className="p-4 space-y-2">
          <p className="rounded-xl border border-indigo-100 bg-indigo-50 p-3 text-sm text-indigo-900">
            تعرض الشاشة آخر 100 سطر مرحّل كحد أقصى. اختر «تصدير الدفتر» للحصول على الفترة كاملة.
          </p>
          {ledger.isLoading && <p role="status">جارٍ تحميل الدفتر…</p>}
          {ledger.isError && <p role="alert">تعذّر تحميل معاينة الدفتر.</p>}
          {(ledger.data ?? []).map((line: any, idx: number) => (
            <div key={idx} className="bg-white rounded-xl border p-3">
              <div className="flex items-center justify-between">
                <div>
                  <p className="font-bold text-sm text-gray-900">{line.account_name}</p>
                  <p className="text-xs text-gray-500">{line.entry_number} · {line.date}</p>
                  <p className="text-xs text-gray-400 mt-0.5">{line.entry_desc}</p>
                </div>
                <div className="text-left">
                  {Number(line.debit) > 0 && <p className="text-sm font-bold text-blue-700">مدين: {Number(line.debit).toLocaleString()}</p>}
                  {Number(line.credit) > 0 && <p className="text-sm font-bold text-green-700">دائن: {Number(line.credit).toLocaleString()}</p>}
                </div>
              </div>
            </div>
          ))}
          {ledger.isSuccess && !ledger.data?.length && (
            <div className="text-center py-12 text-gray-400">
              <BookOpen className="w-12 h-12 mx-auto mb-3 opacity-30" />
              <p>لا توجد حركات مرحّلة بعد</p>
            </div>
          )}
        </div>
      </div>
    );
  }

  // ── EXPENSES ──
  if (view === 'expenses-inventory' || view === 'expenses-admin') {
    const isInventory = view === 'expenses-inventory';
    const data = isInventory ? inventoryExpenses.data : adminExpenses.data;
    const title = isInventory ? 'مصروفات المخزون' : 'المصاريف الإدارية';
    const Icon = isInventory ? Fuel : Building2;
    return (
      <div className="min-h-screen bg-gray-50 pb-20" dir="rtl">
        <div className="bg-white border-b px-4 py-3 flex items-center gap-3 sticky top-0 z-10">
          <button onClick={() => setView('home')} className="p-2 rounded-lg hover:bg-gray-100"><ArrowLeft className="w-5 h-5" /></button>
          <h1 className="font-bold text-gray-900 flex-1">{title}</h1>
          <button onClick={() => { setExpenseType(isInventory ? 'inventory' : 'admin'); setView('new-expense'); }}
            className="bg-blue-600 text-white rounded-lg px-3 py-1.5 text-sm flex items-center gap-1">
            <Plus className="w-4 h-4" /> جديد
          </button>
        </div>
        <div className="p-4 space-y-3">
          <div className="bg-white rounded-xl border p-4">
            <p className="text-xs text-gray-500 mb-1">إجمالي {title}</p>
            <p className="text-2xl font-bold text-gray-900">{fmt((data ?? []).reduce((s: number, e: any) => s + Number(e.amount), 0))}</p>
          </div>
          {(data ?? []).map((exp: any) => (
            <div key={exp.id} className="bg-white rounded-xl border p-4">
              <div className="flex items-start justify-between">
                <div>
                  <p className="font-bold text-sm text-gray-900">{exp.category_name}</p>
                  <p className="text-xs text-gray-500 mt-0.5">{exp.description}</p>
                  {exp.vendor && <p className="text-xs text-gray-400 mt-0.5">المورد: {exp.vendor}</p>}
                  <p className="text-xs text-gray-400 mt-1">{exp.date}</p>
                </div>
                <div className="text-left">
                  <p className="text-base font-bold text-red-700">{Number(exp.amount).toLocaleString()} ر.س</p>
                  <span className={`text-xs px-2 py-0.5 rounded-full mt-1 inline-block ${exp.status === 'approved' ? 'bg-green-100 text-green-700' : 'bg-yellow-100 text-yellow-700'}`}>
                    {exp.status === 'approved' ? '✓ معتمد' : '⏳ معلق'}
                  </span>
                </div>
              </div>
            </div>
          ))}
          {!data?.length && (
            <div className="text-center py-12 text-gray-400">
              <Icon className="w-12 h-12 mx-auto mb-3 opacity-30" />
              <p>لا توجد مصروفات بعد</p>
            </div>
          )}
        </div>
      </div>
    );
  }

  // ── NEW EXPENSE ──
  if (view === 'new-expense') {
    const filteredCats = (categories.data ?? []).filter((c: any) => c.type === expenseType);
    return (
      <div className="min-h-screen bg-gray-50 pb-20" dir="rtl">
        <div className="bg-white border-b px-4 py-3 flex items-center gap-3 sticky top-0 z-10">
          <button onClick={() => setView(expenseType === 'inventory' ? 'expenses-inventory' : 'expenses-admin')} className="p-2 rounded-lg hover:bg-gray-100"><ArrowLeft className="w-5 h-5" /></button>
          <h1 className="font-bold text-gray-900">مصروف جديد</h1>
        </div>
        <div className="p-4 space-y-4">
          <div className="bg-white rounded-xl border p-4 space-y-3">
            <div>
              <label className="text-xs font-medium text-gray-600 block mb-1">نوع المصروف</label>
              <div className="grid grid-cols-3 gap-2">
                {(['inventory', 'admin', 'operational'] as const).map(t => (
                  <button key={t} onClick={() => { setExpenseType(t); setExpenseForm(f => ({ ...f, type: t, categoryId: 0, categoryName: '' })); }}
                    className={`py-2 rounded-lg text-xs font-medium border ${expenseType === t ? 'bg-blue-600 text-white border-blue-600' : 'bg-white text-gray-600 border-gray-200'}`}>
                    {t === 'inventory' ? 'مخزون' : t === 'admin' ? 'إداري' : 'تشغيلي'}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <label className="text-xs font-medium text-gray-600 block mb-1">الفئة *</label>
              <select value={expenseForm.categoryId}
                onChange={e => { const cat = filteredCats.find((c: any) => c.id === Number(e.target.value)); setExpenseForm(f => ({ ...f, categoryId: Number(e.target.value), categoryName: (cat as any)?.name ?? '' })); }}
                className="w-full border rounded-lg px-3 py-2 text-sm">
                <option value={0}>اختر الفئة</option>
                {filteredCats.map((c: any) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </div>
            <div>
              <label className="text-xs font-medium text-gray-600 block mb-1">المبلغ (ر.س) *</label>
              <input type="number" value={expenseForm.amount} placeholder="0.00" onChange={e => setExpenseForm(f => ({ ...f, amount: e.target.value }))} className="w-full border rounded-lg px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="text-xs font-medium text-gray-600 block mb-1">البيان *</label>
              <input type="text" value={expenseForm.description} placeholder="وصف المصروف..." onChange={e => setExpenseForm(f => ({ ...f, description: e.target.value }))} className="w-full border rounded-lg px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="text-xs font-medium text-gray-600 block mb-1">التاريخ</label>
              <input type="date" value={expenseForm.date} onChange={e => setExpenseForm(f => ({ ...f, date: e.target.value }))} className="w-full border rounded-lg px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="text-xs font-medium text-gray-600 block mb-1">المورد</label>
              <input type="text" value={expenseForm.vendor} placeholder="اسم المورد..." onChange={e => setExpenseForm(f => ({ ...f, vendor: e.target.value }))} className="w-full border rounded-lg px-3 py-2 text-sm" />
            </div>
          </div>
          <button
            onClick={() => {
              if (!expenseForm.categoryId) return alert('اختر الفئة');
              if (!expenseForm.amount || Number(expenseForm.amount) <= 0) return alert('أدخل المبلغ');
              if (!expenseForm.description) return alert('أدخل البيان');
              createExpense.mutate({ categoryId: expenseForm.categoryId, categoryName: expenseForm.categoryName, type: expenseType, amount: Number(expenseForm.amount), description: expenseForm.description, date: expenseForm.date, vendor: expenseForm.vendor || undefined });
            }}
            disabled={createExpense.isPending}
            className="w-full bg-blue-600 disabled:bg-gray-300 text-white rounded-xl py-3 font-bold">
            {createExpense.isPending ? 'جاري الحفظ...' : 'حفظ المصروف'}
          </button>
        </div>
      </div>
    );
  }

  // ── ACCOUNTS ──
  if (view === 'accounts') {
    return (
      <div className="min-h-screen bg-gray-50 pb-20" dir="rtl">
        <div className="bg-white border-b px-4 py-3 flex items-center gap-3 sticky top-0 z-10">
          <button onClick={() => setView('home')} className="p-2 rounded-lg hover:bg-gray-100"><ArrowLeft className="w-5 h-5" /></button>
          <h1 className="font-bold text-gray-900">دليل الحسابات</h1>
        </div>
        <div className="p-4 space-y-2">
          {(['asset', 'liability', 'equity', 'revenue', 'expense'] as const).map(type => {
            const typeAccounts = (accounts.data ?? []).filter((a: any) => a.type === type);
            const labels: Record<string, string> = { asset: 'الأصول', liability: 'الالتزامات', equity: 'حقوق الملكية', revenue: 'الإيرادات', expense: 'المصروفات' };
            const colors: Record<string, string> = { asset: 'bg-blue-50 border-blue-200 text-blue-700', liability: 'bg-red-50 border-red-200 text-red-700', equity: 'bg-purple-50 border-purple-200 text-purple-700', revenue: 'bg-green-50 border-green-200 text-green-700', expense: 'bg-orange-50 border-orange-200 text-orange-700' };
            if (!typeAccounts.length) return null;
            return (
              <div key={type} className="bg-white rounded-xl border overflow-hidden">
                <div className={`px-4 py-2 border-b ${colors[type]} font-bold text-sm`}>{labels[type]}</div>
                {typeAccounts.map((acc: any) => (
                  <div key={acc.id} className="px-4 py-3 border-b last:border-0 flex items-center justify-between">
                    <div>
                      <span className="text-xs text-gray-400 font-mono">{acc.code}</span>
                      <p className="text-sm font-medium text-gray-800">{acc.name}</p>
                    </div>
                    <p className="text-sm font-bold text-gray-700">{Number(acc.balance).toLocaleString()} ر.س</p>
                  </div>
                ))}
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  return null;
}
