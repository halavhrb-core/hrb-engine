import { useState } from 'react';
import { printRows, downloadRows } from '@/finance/reportTools.mjs';
import { trpc } from '@/lib/trpc';

/**
 * Customer's consignments.
 *
 * The screen could not display a consignment before, for the same three reasons
 * as the driver view:
 *
 * 1. It fetched only `if (localStorage.getItem('hrb_token'))`. Password sign-in
 *    issues a signed session cookie and no bearer token, so the guard was false
 *    and the request never went out.
 *
 * 2. It read `data.result.data.slice(0, 10)`, but `shipments.list` returns
 *    `{ data, total, page, limit }` inside tRPC's `result.data.json`, so the
 *    slice ran against an object and produced nothing.
 *
 * 3. The tracking box had no handler at all. The input accepted text and the
 *    button had no onClick — a search field that could not search. The list is
 *    now filtered by the same `search` parameter the router already accepts, so
 *    the control does what it appears to do.
 *
 * Status labels follow the schema's enum, which carries the full custody cycle
 * (pending → … → pod_confirmed → invoiced → closed). The previous three-way
 * check left most states rendering as a raw English identifier.
 */
const STATUS_LABELS: Record<string, { label: string; className: string }> = {
  pending: { label: 'قيد الانتظار', className: 'bg-yellow-100 text-yellow-700' },
  draft: { label: 'مسودة', className: 'bg-slate-100 text-slate-700' },
  pending_approval: { label: 'بانتظار الموافقة', className: 'bg-amber-100 text-amber-700' },
  approved: { label: 'معتمدة', className: 'bg-sky-100 text-sky-700' },
  assigned: { label: 'مُسندة', className: 'bg-indigo-100 text-indigo-700' },
  in_transit: { label: 'في الطريق', className: 'bg-blue-100 text-blue-700' },
  delivered: { label: 'تم التسليم', className: 'bg-green-100 text-green-700' },
  pod_confirmed: { label: 'إثبات تسليم مؤكد', className: 'bg-emerald-100 text-emerald-700' },
  invoiced: { label: 'مفوترة', className: 'bg-teal-100 text-teal-700' },
  closed: { label: 'مغلقة', className: 'bg-gray-100 text-gray-700' },
  cancelled: { label: 'ملغاة', className: 'bg-red-100 text-red-700' },
  returned: { label: 'مرتجعة', className: 'bg-orange-100 text-orange-700' },
};

export default function ClientView() {
  const [invoicePage, setInvoicePage] = useState(1);
  const [trackingInput, setTrackingInput] = useState('');
  const [appliedSearch, setAppliedSearch] = useState('');

  const overviewQuery = trpc.externalCustomerPortal.overview.useQuery(undefined, {
    retry: false,
    refetchOnWindowFocus: false,
  });
  const shipmentsQuery = trpc.externalCustomerPortal.listShipments.useQuery(
    { page: 1, limit: 20, ...(appliedSearch ? { search: appliedSearch } : {}) },
    { retry: false, refetchOnWindowFocus: false },
  );
  const invoicesQuery = trpc.externalCustomerPortal.listInvoices.useQuery(
    { page: invoicePage, limit: 20 },
    { retry: false, refetchOnWindowFocus: false },
  );

  const invoiceData = invoicesQuery.data;
  const invoiceStatus: Record<string,string> = {paid:"مدفوعة",sent:"مرسلة",overdue:"متأخرة",draft:"مسودة",cancelled:"ملغاة",partial:"جزئية"};
  const allowedRows = [["رقم الفاتورة","المبلغ بالريال","الضريبة","الحالة","تاريخ الاستحقاق"],
    ...(invoiceData?.data??[]).map(item=>[item.invoiceNumber,String(item.amount),String(item.tax??0),
        invoiceStatus[item.status]??item.status,item.dueDate?new Date(item.dueDate).toLocaleDateString('ar-SA-u-ca-gregory',{timeZone:'Asia/Riyadh'}):"—"])];
  const shipments = shipmentsQuery.data?.data ?? [];
  const loading = shipmentsQuery.isLoading;
  const failed = Boolean(shipmentsQuery.error);

  const applySearch = () => setAppliedSearch(trackingInput.trim());

  return (
    <div className="min-h-screen bg-background" dir="rtl">
      {/* Header */}
      <header className="bg-primary text-primary-foreground p-4">
        <h1 className="text-lg font-bold">مساحة خدماتي</h1>
        <p className="text-xs text-primary-foreground/70 mt-1">
          {overviewQuery.data?.customer.name ? `مرحبًا ${overviewQuery.data.customer.name}` : "بوابة المستفيد — HRB"}
        </p>
      </header>

      {/* Tracking Search */}
      <div className="p-4">
        <div className="flex gap-2">
          <input
            type="text"
            value={trackingInput}
            onChange={(e) => setTrackingInput(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') applySearch(); }}
            placeholder="أدخل رقم التتبع..."
            className="flex-1 px-4 py-3 rounded-xl border border-border bg-card text-sm"
          />
          <button
            onClick={applySearch}
            className="px-4 py-3 bg-primary text-primary-foreground rounded-xl text-sm font-medium"
          >
            تتبع
          </button>
        </div>
        {appliedSearch && (
          <button
            onClick={() => { setTrackingInput(''); setAppliedSearch(''); }}
            className="mt-2 text-xs text-muted-foreground underline"
          >
            إلغاء التصفية على «{appliedSearch}»
          </button>
        )}
      </div>

      {/* Shipments List */}
      <div className="px-4 space-y-3 pb-6">
        <div className="flex items-baseline justify-between">
          <h2 className="font-semibold text-foreground">شحناتي</h2>
          {!loading && !failed && (
            <span className="text-xs text-muted-foreground">
              {shipments.length} من {shipmentsQuery.data?.total ?? 0}
            </span>
          )}
        </div>

        {loading ? (
          <div className="text-center text-muted-foreground py-8">جاري التحميل...</div>
        ) : failed ? (
          /* An unavailable list is not an empty list. Saying "no consignments"
             when the query failed would be a false statement about the
             customer's own cargo. */
          <div className="text-center py-8 bg-red-50 text-red-700 rounded-xl">
            <p className="font-medium">تعذّر تحميل الشحنات</p>
            <p className="text-xs mt-1">{shipmentsQuery.error?.message}</p>
          </div>
        ) : shipments.length === 0 ? (
          <div className="text-center text-muted-foreground py-8 bg-muted/30 rounded-xl">
            <p className="text-3xl mb-2">📦</p>
            <p>{appliedSearch ? 'لا توجد شحنة بهذا الرقم' : 'لا توجد شحنات حالياً'}</p>
          </div>
        ) : (
          shipments.map(s => {
            const tone = STATUS_LABELS[s.status ?? ''] ?? {
              label: s.status ?? 'غير محدد',
              className: 'bg-gray-100 text-gray-700',
            };
            return (
              <div key={s.id} className="bg-card border border-border rounded-xl p-4">
                <div className="flex justify-between items-start mb-2">
                  <span className="text-sm font-medium">
                    {s.trackingNumber || `شحنة #${s.id}`}
                  </span>
                  <span className={`text-xs px-2 py-0.5 rounded-full ${tone.className}`}>
                    {tone.label}
                  </span>
                </div>
                <div className="text-xs text-muted-foreground space-y-1">
                  <p>من: {s.origin || 'غير محدد'}</p>
                  <p>إلى: {s.destination || 'غير محدد'}</p>
                  {/* Carrier liability cover, shown because a consignor is
                      entitled to know whether their cargo is insured. */}
                  {s.insuranceActive && (
                    <p className="text-emerald-700">التغطية التأمينية مفعّلة</p>
                  )}
                  {s.createdAt && (
                    <p>تاريخ الإنشاء: {new Date(s.createdAt).toLocaleDateString('ar-SA')}</p>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>

      <section className="px-4 pb-8" aria-labelledby="invoices-heading">
        <div className="mb-3 flex items-baseline justify-between">
          <h2 id="invoices-heading" className="font-semibold text-foreground">فواتيري المسموحة</h2>
          {!invoicesQuery.isLoading && !invoicesQuery.isError ? (
            <span className="text-xs text-muted-foreground">{invoicesQuery.data?.total ?? 0}</span>
          ) : null}
        </div>
        {invoicesQuery.isFetching ? <p>جارٍ تحميل الفواتير…</p> : invoicesQuery.isError ? (
          <p className="rounded-xl bg-muted/40 p-3 text-sm text-muted-foreground">لا توجد فاتورة متاحة للعرض أو لم يُعتمد الوصول بعد.</p>
        ) : invoicesQuery.data?.data.length ? (
          <div className="space-y-2">
            <div className="flex flex-wrap gap-3 text-sm">
              <button className="rounded-lg border p-2" onClick={()=>downloadRows("Madar-Invoices-"+invoicePage,allowedRows)}>تنزيل الصفحة Excel</button>
              <button className="rounded-lg border p-2" onClick={()=>printRows("فواتيري • صفحة "+invoicePage,allowedRows)}>طباعة الصفحة أو حفظ PDF</button>
            </div>
            {invoicesQuery.data.data.map(invoice => (
              <div key={invoice.id} className="rounded-xl border border-border bg-card p-3 text-sm">
                <div className="flex items-center justify-between gap-3">
                  <span className="font-medium">{invoice.invoiceNumber}</span>
                  <span className="text-xs text-muted-foreground">{invoiceStatus[invoice.status]??invoice.status}</span>
                </div>
                <p className="mt-1 text-xs text-muted-foreground">المبلغ: {invoice.amount ?? "—"} ر.س</p>
              </div>
            ))}
          </div>
        ) : (
          <p className="rounded-xl bg-muted/30 p-3 text-sm text-muted-foreground">لا توجد فواتير مرتبطة بحسابك.</p>
        )}
        <div className="mt-3 flex items-center gap-3 text-sm">
          <button disabled={invoicePage===1||invoicesQuery.isFetching} className="rounded border p-2 disabled:opacity-40" onClick={()=>setInvoicePage(v=>Math.max(1,v-1))}>السابق</button>
          <span>صفحة {invoicePage}</span>
          <button disabled={invoicesQuery.isFetching||invoicesQuery.isError||invoicePage*20>=(invoiceData?.total??0)} className="rounded border p-2 disabled:opacity-40" onClick={()=>setInvoicePage(v=>v+1)}>التالي</button>
        </div>
      </section>
    </div>
  );
}
