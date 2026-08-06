/**
 * HRB Chart of Accounts — شجرة الحسابات الكاملة
 * - هيكل هرمي expand/collapse
 * - بحث وفلاتر
 * - إضافة حساب رئيسي وفرعي
 * - تهيئة القالب السعودي بموافقة صريحة
 * - ميزان المراجعة
 * - قيد محاسبي متوازن
 */
import { useState, useMemo } from 'react';
import { trpc } from '@/lib/trpc';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Loader2, ChevronRight, ChevronDown, Plus, Archive, Search, RefreshCw, BookOpen, Scale, AlertTriangle } from 'lucide-react';
import { toast } from 'sonner';


type AccountType = 'asset' | 'liability' | 'equity' | 'revenue' | 'expense';
type NormalBalance = 'debit' | 'credit';

interface Account {
  id: string;
  account_code: string;
  name_ar: string;
  name_en: string;
  account_type: AccountType;
  parent_id: string | null;
  level: number;
  normal_balance: NormalBalance;
  posting_allowed: boolean;
  is_active: boolean;
  balance: number;
  journal_count: number;
  vat_code: string | null;
  zatca_mapping: string | null;
  children?: Account[];
}

const TYPE_COLORS: Record<AccountType, string> = {
  asset: 'bg-blue-100 text-blue-800',
  liability: 'bg-red-100 text-red-800',
  equity: 'bg-purple-100 text-purple-800',
  revenue: 'bg-green-100 text-green-800',
  expense: 'bg-orange-100 text-orange-800',
};

const TYPE_LABELS: Record<AccountType, string> = {
  asset: 'أصول',
  liability: 'خصوم',
  equity: 'ملكية',
  revenue: 'إيرادات',
  expense: 'مصروفات',
};

function AccountRow({ account, depth = 0, onAddChild, onArchive }: {
  account: Account & { children?: Account[] };
  depth?: number;
  onAddChild: (parent: Account) => void;
  onArchive: (account: Account) => void;
}) {
  const [expanded, setExpanded] = useState(depth < 2);
  const hasChildren = account.children && account.children.length > 0;

  return (
    <>
      <tr className={`border-b border-gray-100 hover:bg-gray-50 transition-colors ${!account.is_active ? 'opacity-50' : ''}`}>
        <td className="py-2 px-3">
          <div className="flex items-center gap-1" style={{ paddingRight: `${depth * 20}px` }}>
            {hasChildren ? (
              <button onClick={() => setExpanded(!expanded)} className="p-0.5 rounded hover:bg-gray-200">
                {expanded ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
              </button>
            ) : (
              <span className="w-4" />
            )}
            <span className="font-mono text-xs text-gray-500 w-16">{account.account_code}</span>
            <span className="font-medium text-sm text-gray-900">{account.name_ar}</span>
            {!account.is_active && <Badge variant="outline" className="text-xs">مؤرشف</Badge>}
            {account.vat_code && <Badge className="text-xs bg-amber-100 text-amber-800">ضريبة</Badge>}
          </div>
        </td>
        <td className="py-2 px-3 text-xs text-gray-500 hidden md:table-cell">{account.name_en}</td>
        <td className="py-2 px-3">
          <Badge className={`text-xs ${TYPE_COLORS[account.account_type]}`}>{TYPE_LABELS[account.account_type]}</Badge>
        </td>
        <td className="py-2 px-3 text-right font-mono text-sm">
          {account.balance !== 0 ? (
            <span className={account.balance > 0 ? 'text-green-700' : 'text-red-700'}>
              {account.balance.toLocaleString('ar-SA', { minimumFractionDigits: 2 })}
            </span>
          ) : (
            <span className="text-gray-400">—</span>
          )}
        </td>
        <td className="py-2 px-3 text-center text-xs text-gray-500">{account.journal_count || '—'}</td>
        <td className="py-2 px-3">
          <div className="flex items-center gap-1">
            {account.posting_allowed && account.is_active && (
              <button
                onClick={() => onAddChild(account)}
                className="p-1 rounded hover:bg-blue-100 text-blue-600"
                title="إضافة حساب فرعي"
              >
                <Plus className="w-3 h-3" />
              </button>
            )}
            {account.is_active && account.journal_count === 0 && (
              <button
                onClick={() => onArchive(account)}
                className="p-1 rounded hover:bg-red-100 text-red-500"
                title="أرشفة"
              >
                <Archive className="w-3 h-3" />
              </button>
            )}
          </div>
        </td>
      </tr>
      {expanded && hasChildren && account.children!.map(child => (
        <AccountRow key={child.id} account={child} depth={depth + 1} onAddChild={onAddChild} onArchive={onArchive} />
      ))}
    </>
  );
}

export default function ChartOfAccounts() {
  
  const [search, setSearch] = useState('');
  const [filterType, setFilterType] = useState<'all' | AccountType>('all');
  const [showAddDialog, setShowAddDialog] = useState(false);
  const [showSaudiDialog, setShowSaudiDialog] = useState(false);
  const [showTrialBalance, setShowTrialBalance] = useState(false);
  const [parentAccount, setParentAccount] = useState<Account | null>(null);
  const [newAccount, setNewAccount] = useState({
    account_code: '',
    name_ar: '',
    name_en: '',
    account_type: 'asset' as AccountType,
    normal_balance: 'debit' as NormalBalance,
    posting_allowed: true,
    cost_center_required: false,
    currency: 'SAR',
    vat_code: null as string | null,
    zatca_mapping: null as string | null,
  });

  const utils = trpc.useUtils();

  const { data: accounts, isLoading, error } = trpc.chartOfAccounts.list.useQuery({
    search,
    account_type: filterType,
    flat: false,
  }, { retry: false });

  const { data: trialBalance } = trpc.chartOfAccounts.trialBalance.useQuery(undefined, {
    enabled: showTrialBalance,
    retry: false,
  });

  const createMut = trpc.chartOfAccounts.create.useMutation({
    onSuccess() {
      utils.chartOfAccounts.list.invalidate();
      utils.chartOfAccounts.trialBalance.invalidate();
      setShowAddDialog(false);
      setParentAccount(null);
      toast('تم إنشاء الحساب بنجاح');
    },
    onError(err) {
      toast.error('خطأ: ' + err.message);
    },
  });

  const archiveMut = trpc.chartOfAccounts.archive.useMutation({
    onSuccess() {
      utils.chartOfAccounts.list.invalidate();
      toast('تم أرشفة الحساب');
    },
    onError(err) {
      toast.error('خطأ: ' + err.message);
    },
  });

  const initSaudiMut = trpc.chartOfAccounts.initSaudiTemplate.useMutation({
    onSuccess(data) {
      utils.chartOfAccounts.list.invalidate();
      setShowSaudiDialog(false);
      toast(`تم تهيئة ${data.count} حساباً بنجاح`);
    },
    onError(err) {
      toast.error('خطأ: ' + err.message);
    },
  });

  const handleAddChild = (parent: Account) => {
    setParentAccount(parent);
    setNewAccount(prev => ({
      ...prev,
      account_type: parent.account_type,
      normal_balance: parent.normal_balance,
    }));
    setShowAddDialog(true);
  };

  const handleSubmit = () => {
    createMut.mutate({
      ...newAccount,
      parent_id: parentAccount?.id ?? null,
    });
  };

  const accountList = (accounts as Account[] | undefined) ?? [];
  const isEmpty = !isLoading && accountList.length === 0;

  return (
    <div className="space-y-4" dir="rtl">
      {/* Header */}
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h2 className="text-xl font-bold text-gray-900">دليل الحسابات</h2>
          <p className="text-sm text-gray-500">شجرة الحسابات المحاسبية — {accountList.length} حساب</p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={() => setShowTrialBalance(!showTrialBalance)}>
            <Scale className="w-4 h-4 ml-1" />
            ميزان المراجعة
          </Button>
          <Button variant="outline" size="sm" onClick={() => setShowSaudiDialog(true)}>
            <BookOpen className="w-4 h-4 ml-1" />
            القالب السعودي
          </Button>
          <Button size="sm" onClick={() => { setParentAccount(null); setShowAddDialog(true); }}
            className="bg-[oklch(0.42_0.22_264)] hover:bg-[oklch(0.48_0.22_264)] text-white">
            <Plus className="w-4 h-4 ml-1" />
            حساب جديد
          </Button>
        </div>
      </div>

      {/* Filters */}
      <div className="flex items-center gap-3 flex-wrap">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
          <Input
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder="بحث بالاسم أو الكود..."
            className="pr-9"
          />
        </div>
        <Select value={filterType} onValueChange={v => setFilterType(v as typeof filterType)}>
          <SelectTrigger className="w-40">
            <SelectValue placeholder="نوع الحساب" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">جميع الأنواع</SelectItem>
            <SelectItem value="asset">أصول</SelectItem>
            <SelectItem value="liability">خصوم</SelectItem>
            <SelectItem value="equity">حقوق الملكية</SelectItem>
            <SelectItem value="revenue">إيرادات</SelectItem>
            <SelectItem value="expense">مصروفات</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {/* Trial Balance */}
      {showTrialBalance && trialBalance && (
        <div className={`p-4 rounded-xl border ${trialBalance.isBalanced ? 'border-green-200 bg-green-50' : 'border-red-200 bg-red-50'}`}>
          <div className="flex items-center justify-between mb-3">
            <h3 className="font-bold text-gray-900">ميزان المراجعة</h3>
            <Badge className={trialBalance.isBalanced ? 'bg-green-100 text-green-800' : 'bg-red-100 text-red-800'}>
              {trialBalance.isBalanced ? '✓ متوازن' : `فرق: ${trialBalance.difference.toFixed(2)}`}
            </Badge>
          </div>
          <div className="grid grid-cols-2 gap-4 text-sm">
            <div className="text-center p-3 bg-white rounded-lg border">
              <div className="text-gray-500">إجمالي المدين</div>
              <div className="text-xl font-bold text-blue-700">{trialBalance.totalDebit.toLocaleString('ar-SA', { minimumFractionDigits: 2 })}</div>
            </div>
            <div className="text-center p-3 bg-white rounded-lg border">
              <div className="text-gray-500">إجمالي الدائن</div>
              <div className="text-xl font-bold text-green-700">{trialBalance.totalCredit.toLocaleString('ar-SA', { minimumFractionDigits: 2 })}</div>
            </div>
          </div>
        </div>
      )}

      {/* Table */}
      <div className="bg-white rounded-xl border border-gray-200 overflow-hidden">
        {isLoading ? (
          <div className="flex items-center justify-center py-16">
            <Loader2 className="w-6 h-6 animate-spin text-blue-600" />
            <span className="mr-2 text-gray-500">جاري تحميل الحسابات...</span>
          </div>
        ) : error ? (
          <div className="flex items-center justify-center py-16 text-red-500 gap-2">
            <AlertTriangle className="w-5 h-5" />
            <span>البيانات غير متاحة حالياً</span>
          </div>
        ) : isEmpty ? (
          <div className="text-center py-16">
            <BookOpen className="w-12 h-12 text-gray-300 mx-auto mb-4" />
            <h3 className="font-medium text-gray-700 mb-2">لا توجد حسابات بعد</h3>
            <p className="text-sm text-gray-500 mb-4">ابدأ بتهيئة القالب السعودي أو أضف حساباً يدوياً</p>
            <Button onClick={() => setShowSaudiDialog(true)} variant="outline">
              <BookOpen className="w-4 h-4 ml-2" />
              تهيئة القالب السعودي
            </Button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-gray-50 border-b border-gray-200">
                <tr>
                  <th className="text-right py-3 px-3 font-semibold text-gray-700">الحساب</th>
                  <th className="text-right py-3 px-3 font-semibold text-gray-700 hidden md:table-cell">الاسم الإنجليزي</th>
                  <th className="text-right py-3 px-3 font-semibold text-gray-700">النوع</th>
                  <th className="text-right py-3 px-3 font-semibold text-gray-700">الرصيد</th>
                  <th className="text-center py-3 px-3 font-semibold text-gray-700">القيود</th>
                  <th className="py-3 px-3"></th>
                </tr>
              </thead>
              <tbody>
                {(accountList as (Account & { children?: Account[] })[]).map(account => (
                  <AccountRow
                    key={account.id}
                    account={account}
                    depth={0}
                    onAddChild={handleAddChild}
                    onArchive={acc => archiveMut.mutate({ id: acc.id })}
                  />
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Add Account Dialog */}
      <Dialog open={showAddDialog} onOpenChange={setShowAddDialog}>
        <DialogContent className="max-w-lg" dir="rtl">
          <DialogHeader>
            <DialogTitle>{parentAccount ? `إضافة حساب فرعي لـ: ${parentAccount.name_ar}` : 'إضافة حساب جديد'}</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-sm font-medium text-gray-700 block mb-1">كود الحساب *</label>
                <Input value={newAccount.account_code} onChange={e => setNewAccount(p => ({ ...p, account_code: e.target.value }))} placeholder="مثال: 1110" />
              </div>
              <div>
                <label className="text-sm font-medium text-gray-700 block mb-1">العملة</label>
                <Input value={newAccount.currency} onChange={e => setNewAccount(p => ({ ...p, currency: e.target.value }))} />
              </div>
            </div>
            <div>
              <label className="text-sm font-medium text-gray-700 block mb-1">الاسم العربي *</label>
              <Input value={newAccount.name_ar} onChange={e => setNewAccount(p => ({ ...p, name_ar: e.target.value }))} placeholder="مثال: النقدية" />
            </div>
            <div>
              <label className="text-sm font-medium text-gray-700 block mb-1">الاسم الإنجليزي *</label>
              <Input value={newAccount.name_en} onChange={e => setNewAccount(p => ({ ...p, name_en: e.target.value }))} placeholder="e.g. Cash" dir="ltr" />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-sm font-medium text-gray-700 block mb-1">نوع الحساب *</label>
                <Select value={newAccount.account_type} onValueChange={v => setNewAccount(p => ({ ...p, account_type: v as AccountType }))}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="asset">أصول</SelectItem>
                    <SelectItem value="liability">خصوم</SelectItem>
                    <SelectItem value="equity">حقوق الملكية</SelectItem>
                    <SelectItem value="revenue">إيرادات</SelectItem>
                    <SelectItem value="expense">مصروفات</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div>
                <label className="text-sm font-medium text-gray-700 block mb-1">الطبيعة</label>
                <Select value={newAccount.normal_balance} onValueChange={v => setNewAccount(p => ({ ...p, normal_balance: v as NormalBalance }))}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="debit">مدين</SelectItem>
                    <SelectItem value="credit">دائن</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="flex items-center gap-4">
              <label className="flex items-center gap-2 text-sm cursor-pointer">
                <input type="checkbox" checked={newAccount.posting_allowed} onChange={e => setNewAccount(p => ({ ...p, posting_allowed: e.target.checked }))} className="rounded" />
                يقبل الترحيل
              </label>
              <label className="flex items-center gap-2 text-sm cursor-pointer">
                <input type="checkbox" checked={newAccount.cost_center_required} onChange={e => setNewAccount(p => ({ ...p, cost_center_required: e.target.checked }))} className="rounded" />
                مركز تكلفة إلزامي
              </label>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowAddDialog(false)}>إلغاء</Button>
            <Button onClick={handleSubmit} disabled={createMut.isPending || !newAccount.account_code || !newAccount.name_ar || !newAccount.name_en}
              className="bg-[oklch(0.42_0.22_264)] text-white">
              {createMut.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : 'إنشاء الحساب'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Saudi Template Dialog */}
      <Dialog open={showSaudiDialog} onOpenChange={setShowSaudiDialog}>
        <DialogContent dir="rtl">
          <DialogHeader>
            <DialogTitle>تهيئة القالب المحاسبي السعودي</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div className="p-4 bg-amber-50 border border-amber-200 rounded-lg">
              <div className="flex items-start gap-2">
                <AlertTriangle className="w-5 h-5 text-amber-600 flex-shrink-0 mt-0.5" />
                <div className="text-sm text-amber-800">
                  <p className="font-semibold mb-1">تنبيه مهم</p>
                  <p>سيتم إنشاء 24 حساباً وفق دليل الحسابات السعودي (SOCPA). هذه العملية لا يمكن التراجع عنها إذا أُضيفت قيود لاحقاً.</p>
                </div>
              </div>
            </div>
            <p className="text-sm text-gray-600">تشمل: أصول، خصوم، حقوق ملكية، إيرادات، مصروفات — مع ربط ZATCA وضريبة القيمة المضافة.</p>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowSaudiDialog(false)}>إلغاء</Button>
            <Button
              onClick={() => initSaudiMut.mutate({ confirmed: true })}
              disabled={initSaudiMut.isPending}
              className="bg-green-600 hover:bg-green-700 text-white"
            >
              {initSaudiMut.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : 'تأكيد التهيئة'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
