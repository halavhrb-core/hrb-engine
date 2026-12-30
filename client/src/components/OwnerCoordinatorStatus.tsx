import { trpc } from '@/lib/trpc';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';

export default function OwnerCoordinatorStatus() {
  const query=trpc.sourceAgent.coordinatorStatus.useQuery(undefined,{enabled:false,retry:false,refetchOnWindowFocus:false,refetchOnReconnect:false});
  const data=query.data;
  const refresh = <button type="button" className="min-h-11 rounded-lg border border-slate-600 px-3 text-sm text-white" disabled={query.isFetching} onClick={() => void query.refetch()}>
    {query.isFetching ? "جارٍ قراءة إيصال المنسق…" : "قراءة إيصال المنسق"}
  </button>;
  return <Card className="border-cyan-900/60 bg-[oklch(0.12_0.02_255)]" dir="rtl">
    <CardHeader><CardTitle>متابعة إلياس · فحص مصادر المختصين</CardTitle></CardHeader>
    <CardContent className="space-y-3">
      <p className="text-sm text-gray-300">تعرض هذه اللوحة آخر فحص محلي للمصادر ومقترحات تطوير الوكلاء. راجع إيصال كل مهمة للتأكد من تنفيذها.</p>
      {refresh}
      {!query.isFetched || query.isFetching ? null : query.error ? <p className="text-amber-300">تعذّرت قراءة الإيصال. يمكنك إعادة المحاولة أو فحص ملفات المهام أدناه.</p> : !data?.available ? <p className="text-amber-300">لا يوجد إيصال تشغيل متاح.</p> : <>
        <p className={data.fresh?'text-green-300':'text-amber-300'}>{data.fresh?'وصل إيصال حديث':'آخر إيصال قديم؛ الحالة الحالية غير مؤكدة'} — {data.observedAt && new Date(data.observedAt).toLocaleString('ar-SA')}</p>
        <p className="text-sm">التخطيط المحلي: {data.modelStatus==='VERIFIED_LOCAL_RESPONSE'?'نجح آخر طلب':data.modelStatus==='NOT_DUE'?'لا توجد مراجعة مستحقة الآن':'لم يثبت نجاحه في آخر دورة'} · المختصون: {data.specialists.length}</p>
        <div className="grid gap-3 md:grid-cols-2">
          {data.specialists.map(agent=><details key={agent.id} className="rounded-xl border border-gray-700 p-3">
            <summary className="cursor-pointer font-bold">{agent.name}</summary>
            <p className="mt-2 text-sm">{!agent.observationFresh?'فحص المصادر قديم أو غير متحقق':agent.sourceStatus==='TENANT_CONTEXT_REQUIRED'?'يحتاج مصادر المنشأة المعزولة':agent.sourceStatus==='SOURCE_INVENTORY_AVAILABLE'?'ملفات المصادر موجودة؛ محتواها يحتاج تقييمًا':'توجد نواقص أو حالة غير موثقة'}</p>
            <p className="text-xs text-gray-300">دورية الفحص: {agent.intervalHours ?? 'غير محددة'} ساعة · الموعد التالي: {agent.nextDue?new Date(agent.nextDue).toLocaleString('ar-SA'):'غير محدد'}</p>
            {agent.proposal?<div className="mt-2 space-y-2 text-sm"><p>اقتراح تطوير — النسخة {agent.proposal.version}</p><p>{agent.proposal.reason}</p><p>{agent.proposal.instruction}</p><ul className="list-inside list-disc">{agent.proposal.knowledge.map((item,index)=><li key={index}>{item}</li>)}</ul></div>:<p className="mt-2 text-xs text-amber-300">اقتراح المعرفة والتعليمات ينتظر دورة التخطيط.</p>}
          </details>)}
        </div>
      </>}
    </CardContent>
  </Card>;
}
