import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { AlertTriangle, CalendarClock, CheckCircle2, PlayCircle, RefreshCw, Wrench } from "lucide-react";
import { trpc } from "@/lib/trpc";

const priorities = ["LOW","MEDIUM","HIGH","CRITICAL"] as const;

export default function MaintenanceSector() {
  const navigate = useNavigate();
  const utils = trpc.useUtils();
  const modules = trpc.modules.current.useQuery();
  const sites = trpc.siteOperations.listSites.useQuery();
  const readiness = trpc.maintenance.readiness.useQuery();
  const summary = trpc.maintenance.summary.useQuery();
  const assets = trpc.maintenance.listAssets.useQuery();
  const plans = trpc.maintenance.listPlans.useQuery();
  const orders = trpc.maintenance.listWorkOrders.useQuery({ limit: 100 });
  const isAdmin = modules.data?.access.role === "admin";
  const [asset, setAsset] = useState({ branchId:"", assetCode:"", name:"", category:"", manufacturer:"", model:"", criticality:"MEDIUM" as typeof priorities[number] });
  const [plan, setPlan] = useState({ assetId:"", name:"", frequencyDays:"30", nextDueDate:"", instructions:"" });
  const [notice,setNotice]=useState<string|null>(null);

  const refresh=async()=>Promise.all([
    utils.maintenance.summary.invalidate(),
    utils.maintenance.listAssets.invalidate(),
    utils.maintenance.listPlans.invalidate(),
    utils.maintenance.listWorkOrders.invalidate(),
  ]);
  const createAsset=trpc.maintenance.createAsset.useMutation({onSuccess:async()=>{setAsset({branchId:"",assetCode:"",name:"",category:"",manufacturer:"",model:"",criticality:"MEDIUM"});await refresh();setNotice("تم حفظ أصل الصيانة.");}});
  const createPlan=trpc.maintenance.createPlan.useMutation({onSuccess:async()=>{setPlan({assetId:"",name:"",frequencyDays:"30",nextDueDate:"",instructions:""});await refresh();setNotice("تم حفظ خطة الصيانة الوقائية.");}});
  const generate=trpc.maintenance.generateDue.useMutation({onSuccess:async r=>{await refresh();setNotice(`تم إنشاء ${r.created} أوامر صيانة مستحقة.`);}});
  const start=trpc.maintenance.startWorkOrder.useMutation({onSuccess:refresh});
  const complete=trpc.maintenance.completeWorkOrder.useMutation({onSuccess:refresh});

  const missing = readiness.data
    ? (["assets","plans","orders"] as const).filter(key=>readiness.data?.[key]!==true)
    : [];
  const loading=readiness.isLoading||summary.isLoading||assets.isLoading||plans.isLoading||orders.isLoading||sites.isLoading;
  const failed=readiness.isError||summary.isError||assets.isError||plans.isError||orders.isError||sites.isError;

  if(loading)return <main className="p-6" dir="rtl"><p>جارٍ تحميل محرك الصيانة…</p></main>;
  if(failed||!readiness.data||missing.length>0)return <main className="mx-auto max-w-5xl p-6" dir="rtl"><section className="rounded-2xl border border-red-200 bg-red-50 p-5"><h1 className="font-black text-red-950">محرك الصيانة غير جاهز بنيوياً</h1><p className="mt-2 text-sm text-red-800">لن تظهر صفحة فارغة. يلزم اكتمال ترحيل جداول الصيانة قبل التشغيل.</p><button type="button" onClick={()=>void readiness.refetch()} className="mt-4 rounded-xl bg-red-700 px-4 py-2 text-sm font-bold text-white">إعادة الفحص</button></section></main>;

  if((sites.data?.length??0)===0)return <main className="mx-auto max-w-5xl p-6" dir="rtl"><section className="rounded-2xl border border-amber-200 bg-amber-50 p-5"><h1 className="font-black text-amber-950">أضف موقع المصنع قبل أصول الصيانة</h1><p className="mt-2 text-sm text-amber-900">كل آلة أو معدة يجب أن ترتبط بموقع فعلي.</p><button type="button" onClick={()=>navigate("/locations/branches")} className="mt-4 rounded-xl bg-amber-700 px-4 py-2 text-sm font-bold text-white">فتح إعداد مواقع المصنع</button></section></main>;

  return <main className="mx-auto max-w-6xl space-y-6 p-4 md:p-6" dir="rtl">
    <header className="rounded-3xl bg-slate-950 p-6 text-white"><div className="flex items-center gap-3"><Wrench className="h-7 w-7 text-orange-300"/><div><p className="text-xs font-bold text-orange-300">محرك الصيانة الوقائية</p><h1 className="mt-1 text-2xl font-black">الأصول والخطط وأوامر الصيانة</h1></div></div><p className="mt-3 text-sm leading-7 text-slate-200">المواعيد والأوامر من قاعدة المؤسسة نفسها. عند إكمال أمر وقائي ينتقل موعد الخطة تلقائياً حسب دوريتها.</p></header>
    {notice&&<section className="rounded-xl border border-blue-200 bg-blue-50 p-3 text-sm text-blue-900">{notice}</section>}
    <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
      <article className="rounded-2xl border p-4"><p className="text-xs text-muted-foreground">الأصول النشطة</p><p className="mt-1 text-2xl font-black">{summary.data?.activeAssets??0}</p></article>
      <article className="rounded-2xl border p-4"><p className="text-xs text-muted-foreground">الخطط</p><p className="mt-1 text-2xl font-black">{summary.data?.activePlans??0}</p></article>
      <article className="rounded-2xl border p-4"><p className="text-xs text-muted-foreground">أوامر مفتوحة</p><p className="mt-1 text-2xl font-black">{summary.data?.openOrders??0}</p></article>
      <article className="rounded-2xl border border-red-200 bg-red-50 p-4"><p className="text-xs text-red-700">متأخرة</p><p className="mt-1 text-2xl font-black text-red-950">{summary.data?.overdueOrders??0}</p></article>
      <article className="rounded-2xl border border-amber-200 bg-amber-50 p-4"><p className="text-xs text-amber-700">مستحقة خلال 7 أيام</p><p className="mt-1 text-2xl font-black text-amber-950">{summary.data?.dueSoon??0}</p></article>
    </section>

    {isAdmin&&<section className="grid gap-5 lg:grid-cols-2">
      <form className="space-y-3 rounded-2xl border p-5" onSubmit={e=>{e.preventDefault();createAsset.mutate({branchId:Number(asset.branchId),assetCode:asset.assetCode,name:asset.name,category:asset.category||undefined,manufacturer:asset.manufacturer||undefined,model:asset.model||undefined,criticality:asset.criticality});}}>
        <h2 className="font-black">إضافة آلة أو أصل</h2>
        <select required value={asset.branchId} onChange={e=>setAsset(v=>({...v,branchId:e.target.value}))} className="min-h-11 w-full rounded-xl border px-3"><option value="">اختر موقع المصنع</option>{sites.data?.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select>
        <div className="grid grid-cols-2 gap-2"><input required value={asset.assetCode} onChange={e=>setAsset(v=>({...v,assetCode:e.target.value}))} placeholder="رمز الأصل" className="min-h-11 rounded-xl border px-3"/><input required value={asset.name} onChange={e=>setAsset(v=>({...v,name:e.target.value}))} placeholder="اسم الآلة/المعدة" className="min-h-11 rounded-xl border px-3"/></div>
        <div className="grid grid-cols-2 gap-2"><input value={asset.category} onChange={e=>setAsset(v=>({...v,category:e.target.value}))} placeholder="الفئة" className="min-h-11 rounded-xl border px-3"/><select value={asset.criticality} onChange={e=>setAsset(v=>({...v,criticality:e.target.value as typeof asset.criticality}))} className="min-h-11 rounded-xl border px-3">{priorities.map(p=><option key={p}>{p}</option>)}</select></div>
        <div className="grid grid-cols-2 gap-2"><input value={asset.manufacturer} onChange={e=>setAsset(v=>({...v,manufacturer:e.target.value}))} placeholder="المصنّع" className="min-h-11 rounded-xl border px-3"/><input value={asset.model} onChange={e=>setAsset(v=>({...v,model:e.target.value}))} placeholder="الموديل" className="min-h-11 rounded-xl border px-3"/></div>
        <button disabled={createAsset.isPending||!asset.branchId||!asset.assetCode.trim()||!asset.name.trim()} className="min-h-11 w-full rounded-xl bg-orange-700 font-bold text-white disabled:opacity-50">{createAsset.isPending?"جارٍ الحفظ…":"حفظ الأصل"}</button>
        {createAsset.error&&<p className="text-sm text-red-700">{createAsset.error.message}</p>}
      </form>

      <form className="space-y-3 rounded-2xl border p-5" onSubmit={e=>{e.preventDefault();createPlan.mutate({assetId:plan.assetId,name:plan.name,frequencyDays:Number(plan.frequencyDays),nextDueDate:plan.nextDueDate,instructions:plan.instructions||undefined});}}>
        <h2 className="font-black">خطة صيانة وقائية</h2>
        {(assets.data?.length??0)===0?<div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">أضف أول آلة أو أصل من النموذج المجاور.</div>:<>
          <select required value={plan.assetId} onChange={e=>setPlan(v=>({...v,assetId:e.target.value}))} className="min-h-11 w-full rounded-xl border px-3"><option value="">اختر الأصل</option>{assets.data?.map((a:any)=><option key={a.id} value={a.id}>{a.assetCode} — {a.name}</option>)}</select>
          <input required value={plan.name} onChange={e=>setPlan(v=>({...v,name:e.target.value}))} placeholder="اسم الخطة — مثال صيانة ماكينة التعبئة" className="min-h-11 w-full rounded-xl border px-3"/>
          <div className="grid grid-cols-2 gap-2"><input required type="number" min="1" max="3650" value={plan.frequencyDays} onChange={e=>setPlan(v=>({...v,frequencyDays:e.target.value}))} placeholder="كل كم يوم" className="min-h-11 rounded-xl border px-3"/><input required type="date" value={plan.nextDueDate} onChange={e=>setPlan(v=>({...v,nextDueDate:e.target.value}))} className="min-h-11 rounded-xl border px-3"/></div>
          <textarea value={plan.instructions} onChange={e=>setPlan(v=>({...v,instructions:e.target.value}))} placeholder="تعليمات الصيانة" className="min-h-20 w-full rounded-xl border p-3"/>
          <button disabled={createPlan.isPending||!plan.assetId||!plan.name.trim()||!plan.nextDueDate} className="min-h-11 w-full rounded-xl bg-orange-700 font-bold text-white disabled:opacity-50">{createPlan.isPending?"جارٍ الحفظ…":"حفظ الخطة"}</button>
          {createPlan.error&&<p className="text-sm text-red-700">{createPlan.error.message}</p>}
        </>}
      </form>
    </section>}

    <section className="rounded-2xl border p-5">
      <div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="font-black">أوامر الصيانة</h2><p className="mt-1 text-xs text-muted-foreground">يمكن توليد الأوامر المستحقة من الخطط بضغطة واحدة.</p></div>{isAdmin&&<button type="button" disabled={generate.isPending} onClick={()=>generate.mutate()} className="inline-flex items-center gap-2 rounded-xl bg-orange-700 px-4 py-2 text-sm font-bold text-white"><RefreshCw className="h-4 w-4"/>{generate.isPending?"جارٍ التوليد…":"توليد المستحق"}</button>}</div>
      {(orders.data?.length??0)===0?<div className="mt-4 rounded-xl border border-dashed p-5"><CalendarClock className="h-6 w-6 text-muted-foreground"/><p className="mt-2 font-bold">لا يوجد أمر صيانة الآن</p><p className="mt-1 text-sm text-muted-foreground">{(plans.data?.length??0)>0?"إذا حان موعد خطة، اضغط «توليد المستحق».":"أنشئ خطة صيانة وقائية أولاً."}</p></div>:<div className="mt-4 space-y-3">{orders.data?.map((o:any)=><article key={o.id} className="rounded-xl border p-4"><div className="flex flex-wrap items-start justify-between gap-3"><div><p className="font-black">{o.title}</p><p className="mt-1 text-xs text-muted-foreground">{o.assetCode} — {o.assetName} · الاستحقاق: {o.dueDate??"غير محدد"}</p></div><span className="rounded-full border px-2.5 py-1 text-xs font-bold">{o.status} · {o.priority}</span></div>{o.dueDate&&new Date(o.dueDate)<new Date()&&o.status!=="COMPLETED"&&<p className="mt-3 flex items-center gap-2 text-sm font-bold text-red-700"><AlertTriangle className="h-4 w-4"/>متأخر عن الموعد</p>}{isAdmin&&<div className="mt-4 flex gap-2">{o.status==="OPEN"&&<button type="button" onClick={()=>start.mutate({id:o.id})} className="inline-flex items-center gap-1 rounded-lg bg-blue-700 px-3 py-2 text-xs font-bold text-white"><PlayCircle className="h-4 w-4"/>بدء</button>}{["OPEN","IN_PROGRESS"].includes(o.status)&&<button type="button" onClick={()=>complete.mutate({id:o.id})} className="inline-flex items-center gap-1 rounded-lg bg-emerald-700 px-3 py-2 text-xs font-bold text-white"><CheckCircle2 className="h-4 w-4"/>إكمال</button>}</div>}</article>)}</div>}
    </section>
  </main>;
}
