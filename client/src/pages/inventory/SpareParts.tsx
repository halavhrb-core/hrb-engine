/**
 * Spare parts inventory — the second sector in the development order.
 *
 * This page previously rendered a hard-coded EmptyState and called nothing. It
 * always said "لا توجد قطع غيار" whether the tenant held zero parts or ten
 * thousand: a claim about the data made without consulting it.
 *
 * Meanwhile two implementations of this sector existed in the tree:
 *
 *   spareParts.list        publicProcedure -> SELECT * FROM spareparts WHERE 1=1
 *                          The legacy table has no tenant_id column, so the query
 *                          cannot be scoped. It is held closed by the legal-data
 *                          admission gate, correctly.
 *   inventory.listSpareParts / sparePartsSummary
 *                          admittedTenantProcedure -> spare_parts WHERE
 *                          tenant_id = ctx.tenantId AND is_active = true, with
 *                          search over name/sku/original_part_number and a
 *                          low-stock filter, plus reorder_point, VAT and cost
 *                          separated from sell price.
 *
 * The isolated implementation was complete, registered, and unreferenced by any
 * screen. This page is pointed at it rather than a new router being written, and
 * the orphaned SparePartsPage.tsx — which called the closed legacy path and was
 * never added to the route table — is left out of the routing on purpose.
 *
 * Columns follow the deployed spare_parts schema: sku, original_part_number,
 * cost_price/sell_price and greatest(min_quantity, reorder_point) as the low-stock
 * threshold, matching the server's own definition of low stock so the badge here
 * and the count in sparePartsSummary can never disagree.
 */
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Wrench, Search, AlertTriangle, Plus } from 'lucide-react';
import { trpc } from '@/lib/trpc';
import { Input } from '@/components/ui/input';
import { EmptyState } from '@/components/EmptyState';

type SparePart = {
  id: number;
  sku: string;
  name: string;
  brand: string | null;
  category: string | null;
  original_part_number: string | null;
  quantity: number;
  min_quantity: number;
  reorder_point: number;
  cost_price: string;
  sell_price: string;
};

/**
 * sparePartsSummary is a raw SQL aggregate, so tRPC infers `{}` for its row and
 * every field read fails to type-check. The shape is asserted here against the
 * router's own SELECT list rather than the router being rewritten, because the
 * aggregate uses count(*) FILTER and coalesce(sum(...)) — expressions Drizzle's
 * query builder cannot express as cleanly, and the numeric columns are returned
 * as text on purpose so a currency total never passes through a float.
 */
type SparePartsSummary = {
  sku_count: number;
  total_quantity: number;
  inventory_value: string;
  low_stock_count: number;
};

const riyal = (v: number) =>
  v.toLocaleString('ar-SA', { maximumFractionDigits: 2 });

export default function SpareParts() {
  const [search, setSearch] = useState('');
  const [lowStockOnly, setLowStockOnly] = useState(false);
  const [page, setPage] = useState(1);
  const [showCreate, setShowCreate] = useState(false);
  const [sku, setSku] = useState('');
  const [name, setName] = useState('');
  const [originalPartNumber, setOriginalPartNumber] = useState('');
  const [sellPrice, setSellPrice] = useState('');
  const [costPrice, setCostPrice] = useState('');
  const [createError, setCreateError] = useState('');
  const utils = trpc.useUtils();
  const create = trpc.inventory.createSparePart.useMutation({
    onSuccess: async () => {
      setShowCreate(false);
      setSku(''); setName(''); setOriginalPartNumber(''); setSellPrice(''); setCostPrice(''); setCreateError('');
      setPage(1);
      await Promise.all([utils.inventory.listSpareParts.invalidate(), utils.inventory.sparePartsSummary.invalidate()]);
    },
    onError: error => setCreateError(error.message),
  });

  const list = trpc.inventory.listSpareParts.useQuery({
    search,
    lowStock: lowStockOnly,
    limit: 101,
    offset: (page - 1) * 100,
  });
  const summaryQuery = trpc.inventory.sparePartsSummary.useQuery();

  const allRows = (list.data ?? []) as SparePart[];
  const rows = allRows.slice(0, 100);
  const summary = summaryQuery.data as SparePartsSummary | undefined;

  return (
    <div className="p-4 md:p-6 space-y-4" dir="rtl">
      <div className="flex items-start justify-between gap-4 flex-wrap">
        <h1 className="text-2xl font-bold flex items-center gap-2">
          <Wrench className="w-6 h-6 text-blue-600" />
          قطع الغيار
        </h1>
        <button type="button" onClick={() => setShowCreate(value => !value)} className="flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-white">
          <Plus size={16} /> إضافة صنف
        </button>
        <Link to="/inventory/spare-parts-dispatch" className="rounded-lg border border-blue-600 px-4 py-2 text-blue-700 dark:text-blue-300">
          صرف قطع الغيار
        </Link>
        {summary && (
          <div className="flex gap-4 text-sm">
            <span className="text-muted-foreground">
              الأصناف: <b className="text-foreground">{summary.sku_count}</b>
            </span>
            <span className="text-muted-foreground">
              الكمية: <b className="text-foreground">{summary.total_quantity}</b>
            </span>
            <span className="text-muted-foreground">
              قيمة المخزون:{' '}
              <b className="text-foreground">{riyal(Number(summary.inventory_value))} ر.س</b>
            </span>
            {summary.low_stock_count > 0 && (
              <span className="text-red-500 flex items-center gap-1">
                <AlertTriangle size={14} />
                منخفض: <b>{summary.low_stock_count}</b>
              </span>
            )}
          </div>
        )}
      </div>

      {showCreate && (
        <form className="hrb-card p-4 grid gap-3 md:grid-cols-2" onSubmit={event => {
          event.preventDefault();
          setCreateError('');
          create.mutate({ sku: sku.trim(), name: name.trim(), originalPartNumber: originalPartNumber.trim() || undefined,
            sellPrice: Number(sellPrice), costPrice: Number(costPrice) });
        }}>
          <h2 className="font-bold md:col-span-2">صنف جديد لهذا الحساب</h2>
          <Input aria-label="رقم الصنف" placeholder="رقم الصنف" required maxLength={50} value={sku} onChange={event => setSku(event.target.value)} />
          <Input aria-label="اسم الصنف" placeholder="اسم الصنف" required minLength={2} maxLength={255} value={name} onChange={event => setName(event.target.value)} />
          <Input aria-label="رقم القطعة الأصلي" placeholder="رقم القطعة الأصلي (اختياري)" maxLength={100} value={originalPartNumber} onChange={event => setOriginalPartNumber(event.target.value)} />
          <Input aria-label="سعر التكلفة" placeholder="سعر التكلفة" type="number" min="0" step="0.01" required value={costPrice} onChange={event => setCostPrice(event.target.value)} />
          <Input aria-label="سعر البيع" placeholder="سعر البيع" type="number" min="0" step="0.01" required value={sellPrice} onChange={event => setSellPrice(event.target.value)} />
          {createError && <p role="alert" className="text-red-600 md:col-span-2">تعذر حفظ الصنف: {createError}</p>}
          <button type="submit" disabled={create.isPending} className="rounded-lg bg-blue-600 px-4 py-2 text-white disabled:opacity-50">{create.isPending ? 'جارٍ الحفظ...' : 'حفظ الصنف'}</button>
        </form>
      )}

      <div className="hrb-card p-4 flex gap-3 flex-wrap items-center">
        <div className="relative flex-1 min-w-[240px]">
          <Search
            size={16}
            className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground"
          />
          <Input
            placeholder="بحث بالاسم أو رقم القطعة أو رقم الصنف..."
            value={search}
            onChange={e => { setSearch(e.target.value); setPage(1); }}
            className="pr-9"
          />
        </div>
        <label className="flex items-center gap-2 text-sm cursor-pointer">
          <input
            type="checkbox"
            checked={lowStockOnly}
            onChange={e => { setLowStockOnly(e.target.checked); setPage(1); }}
          />
          المخزون المنخفض فقط
        </label>
      </div>

      {list.isLoading ? (
        <div className="flex items-center justify-center h-48">
          <div className="w-7 h-7 border-2 border-primary border-t-transparent rounded-full animate-spin" />
        </div>
      ) : list.isError ? (
        // An error is not an empty inventory. Saying "no parts" when the query
        // failed is the same fabrication this page was built on.
        <div className="hrb-card p-6 text-center text-red-500 text-sm">
          تعذر تحميل قطع الغيار: {list.error.message}
        </div>
      ) : rows.length === 0 ? (
        <EmptyState
          icon="package"
          title={search || lowStockOnly ? 'لا نتائج مطابقة' : 'لا توجد قطع غيار'}
          description={
            search || lowStockOnly
              ? 'جرّب تعديل البحث أو إلغاء تصفية المخزون المنخفض'
              : 'أضف قطع غيار المركبات لإدارة الصيانة الوقائية'
          }
        />
      ) : (
        <div className="hrb-card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="border-b border-border bg-secondary/30">
                <tr>
                  {['رقم الصنف', 'الاسم', 'الماركة', 'الفئة', 'رقم القطعة الأصلي', 'الكمية', 'سعر البيع', 'الحالة'].map(h => (
                    <th
                      key={h}
                      className="text-right py-3 px-4 text-muted-foreground font-medium whitespace-nowrap"
                    >
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map(p => {
                  const threshold = Math.max(Number(p.min_quantity), Number(p.reorder_point));
                  const low = Number(p.quantity) <= threshold;
                  return (
                    <tr key={p.id} className="border-b border-border/50 hover:bg-secondary/20">
                      <td className="py-3 px-4 font-mono text-xs text-primary">{p.sku}</td>
                      <td className="py-3 px-4 text-foreground">{p.name}</td>
                      <td className="py-3 px-4 text-muted-foreground">{p.brand ?? '—'}</td>
                      <td className="py-3 px-4 text-muted-foreground">{p.category ?? '—'}</td>
                      <td className="py-3 px-4 font-mono text-xs text-muted-foreground">
                        {p.original_part_number ?? '—'}
                      </td>
                      <td className="py-3 px-4">
                        <span className={`font-semibold ${low ? 'text-red-500' : 'text-green-500'}`}>
                          {p.quantity}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-foreground">{riyal(Number(p.sell_price))} ر.س</td>
                      <td className="py-3 px-4">
                        {low ? (
                          <span className="flex items-center gap-1 text-xs text-red-500">
                            <AlertTriangle size={12} /> مخزون منخفض
                          </span>
                        ) : (
                          <span className="text-xs text-green-500">متوفر</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
      {!list.isError && !list.isLoading && (page > 1 || allRows.length > 100) && (
        <div className="flex items-center gap-3 justify-end text-sm">
          <button type="button" disabled={page === 1} onClick={() => setPage(value => value - 1)} className="rounded border px-3 py-2 disabled:opacity-40">السابق</button>
          <span>صفحة {page}</span>
          <button type="button" disabled={allRows.length <= 100} onClick={() => setPage(value => value + 1)} className="rounded border px-3 py-2 disabled:opacity-40">التالي</button>
        </div>
      )}
    </div>
  );
}
