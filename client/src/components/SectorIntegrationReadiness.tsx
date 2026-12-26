import { DatabaseZap, RefreshCw, ShieldCheck } from 'lucide-react';
import { trpc } from '@/lib/trpc';

const labels: Record<string, string> = {
  SPARE_PARTS: 'قطع الغيار',
  GROCERY: 'البقالات والسوبرماركت',
  LOGISTICS: 'اللوجستيات',
  MANUFACTURING: 'التصنيع والتوزيع',
};

const stateStyle: Record<string, string> = {
  NO_CLIENT_BATCH: 'bg-slate-100 text-slate-700 border-slate-200',
  STAGED_OR_REVIEW_REQUIRED: 'bg-amber-100 text-amber-800 border-amber-200',
  VERIFIED_BATCH_PRESENT: 'bg-emerald-100 text-emerald-800 border-emerald-200',
};

const stateLabel: Record<string, string> = {
  NO_CLIENT_BATCH: 'لا توجد دفعة عميل',
  STAGED_OR_REVIEW_REQUIRED: 'قيد المراجعة أو الاستقبال',
  VERIFIED_BATCH_PRESENT: 'دفعة متحققة موجودة',
};

export default function SectorIntegrationReadiness() {
  const readiness = trpc.ingestion.sectorReadiness.useQuery(undefined, { retry: false });

  return (
    <section className="rounded-2xl border border-slate-200 bg-white shadow-sm" dir="rtl">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-4">
        <div className="flex items-center gap-3">
          <div className="rounded-xl bg-gradient-to-br from-emerald-600 to-teal-700 p-2.5 text-white"><DatabaseZap className="h-5 w-5" /></div>
          <div>
            <h2 className="font-bold text-slate-900">ربط الطبقة الذكية بالأنظمة القائمة</h2>
            <p className="text-xs text-slate-500">الاستقبال يمر عبر staging ثم dry-run ثم اعتماد بشري؛ لا استبدال للنظام المحاسبي أو قواعد العميل.</p>
          </div>
        </div>
        <button type="button" onClick={() => void readiness.refetch()} className="inline-flex items-center gap-2 rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50">
          <RefreshCw className={`h-4 w-4 ${readiness.isFetching ? 'animate-spin' : ''}`} /> تحديث
        </button>
      </header>
      <div className="p-5">
        {readiness.isLoading ? <p className="text-sm text-slate-500">جارٍ قراءة حالة الربط من البيانات الفعلية…</p> : null}
        {readiness.isError ? <p className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">{readiness.error.message}</p> : null}
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
          {(readiness.data?.sectors ?? []).filter(sector => Object.hasOwn(labels, sector.sectorCode)).map((sector) => (
            <article key={sector.sectorCode} className="rounded-xl border border-slate-200 bg-slate-50 p-4">
              <div className="flex items-start justify-between gap-3">
                <div><h3 className="font-semibold text-slate-900">{labels[sector.sectorCode] ?? sector.sectorCode}</h3><p className="mt-1 text-xs text-slate-500">{sector.contractEntities.join(' · ')}</p></div>
                <span className={`rounded-full border px-2 py-1 text-xs font-semibold ${stateStyle[sector.connectionState]}`}>{stateLabel[sector.connectionState]}</span>
              </div>
              <div className="mt-4 grid grid-cols-3 gap-2 text-center text-xs">
                <div className="rounded-lg bg-white p-2"><strong className="block text-base text-slate-900">{sector.batchCount}</strong><span className="text-slate-500">دفعات</span></div>
                <div className="rounded-lg bg-white p-2"><strong className="block text-base text-slate-900">{sector.acceptedBatchCount}</strong><span className="text-slate-500">متحققة</span></div>
                <div className="rounded-lg bg-white p-2"><strong className="block text-base text-slate-900">{sector.activeMappingRuleCount}</strong><span className="text-slate-500">قواعد ربط</span></div>
              </div>
              <div className="mt-3 flex items-center gap-2 text-xs text-slate-600"><ShieldCheck className="h-4 w-4 text-emerald-600" />لا تُفعّل طبقة الذكاء قبل وجود مصدر متحقق وموافقة بشرية.</div>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}
