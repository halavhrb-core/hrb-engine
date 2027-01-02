import React, { useRef, useState } from "react";
import { Calculator, ChevronLeft, MessagesSquare, ShoppingBag, Truck, Video } from "lucide-react";
import { Link } from "react-router-dom";
import { trpc } from "@/lib/trpc";
import { FABRIC_STATE_LABELS, type FabricService, type FabricState, type PathReceipt, type ServiceId } from "@shared/integration-fabric";
import type { IntegrationCatalogEntry } from "@shared/integration-catalog";

export type FabricServiceView = FabricService & {receipt:PathReceipt|null;nativeAllowed:boolean;state:FabricState;operationalAcceptance:"UNVERIFIED";detectedProviderIntegrationId?:string|null};
const serviceIcons = { accounting: Calculator, commerce: ShoppingBag, communications: MessagesSquare, vision: Video, fleet: Truck };

export default function ServicePathChooser({services,selectedId,catalog,onSelect,onOpenProvider,onRefresh,onNativeSelected,grouped=false,selectionRef}:{
  services:readonly FabricServiceView[];selectedId:string|null;catalog:readonly IntegrationCatalogEntry[];
  grouped?:boolean;
  selectionRef?:React.Ref<HTMLDivElement>;
  onSelect:(id:ServiceId)=>void;onOpenProvider:(entry:IntegrationCatalogEntry)=>void;onRefresh:()=>Promise<unknown>;onNativeSelected:()=>void;
}) {
  const selected=services.find(s=>s.id===selectedId);
  const save=trpc.integrations.selectServicePath.useMutation();
  const [editingExisting,setEditingExisting]=useState(false);
  const [provider,setProvider]=useState(selected?.receipt?.providerIntegrationId??selected?.detectedProviderIntegrationId??"");
  const [complete,setComplete]=useState(selected?.receipt?.executionPath==="HYBRID");
  const [notice,setNotice]=useState("");
  const request=useRef<{signature:string;key:string}|null>(null);
  const choose=async(path:"LINK_EXISTING"|"HRB_NATIVE")=>{
    if(!selected)return;
    const body={serviceId:selected.id,path,providerIntegrationId:path==="LINK_EXISTING"?provider||selected.receipt?.providerIntegrationId||null:null,
      completeWithHrb:path==="LINK_EXISTING"&&complete,expectedRevision:selected.receipt?.revision??0};
    const signature=JSON.stringify(body);
    if(request.current?.signature!==signature)request.current={signature,key:crypto.randomUUID()};
    try {
      const receipt=await save.mutateAsync({...body,idempotencyKey:request.current!.key});
      setNotice("حُفظت طريقة تشغيل الخدمة داخل مؤسستك.");
      request.current=null;await onRefresh();
      if(path==="LINK_EXISTING") {
        const entry=catalog.find(item=>item.id===receipt.providerIntegrationId);
        if(entry)onOpenProvider(entry);
      } else {setEditingExisting(false);onNativeSelected();}
    } catch {setNotice("تعذر حفظ الاختيار. أعد تحميل الحالة ثم حاول مجددًا.");}
  };
  return <section aria-label="طريقة تشغيل خدمات المؤسسة" className="space-y-4">
    <div className={grouped ? "divide-y divide-border overflow-hidden rounded-[22px] bg-card" : "grid gap-3 sm:grid-cols-2 lg:grid-cols-5"}>
      {services.map(service=>{
        const ServiceIcon = serviceIcons[service.id];
        const active = selected?.id === service.id;
        return <button key={service.id} type="button" data-testid={"service-"+service.id}
        onClick={()=>{onSelect(service.id);setProvider(service.receipt?.providerIntegrationId??service.detectedProviderIntegrationId??"");setComplete(service.receipt?.executionPath==="HYBRID");setEditingExisting(false);setNotice("");}}
        aria-pressed={active}
        className={grouped
          ? "flex w-full items-center gap-3 px-4 py-3 text-right focus-visible:outline-offset-[-3px] hover:bg-muted aria-pressed:bg-blue-50 dark:aria-pressed:bg-blue-950"
          : "rounded-2xl border p-4 text-right "+(active?"border-blue-500 bg-blue-50":"border-slate-200 bg-white")}>
        {grouped && <ServiceIcon aria-hidden className="size-6 shrink-0 text-blue-700 dark:text-blue-300" />}
        <span className="min-w-0 flex-1">
          <strong className="block text-base">{service.titleAr}</strong>
          <span className={grouped ? "block text-sm text-muted-foreground" : "mt-2 block text-xs text-slate-600"}>{FABRIC_STATE_LABELS[service.state]}</span>
        </span>
        {grouped && <ChevronLeft aria-hidden className="size-5 shrink-0 text-muted-foreground" />}
      </button>})}
    </div>
    {selected&&<div ref={selectionRef} className="scroll-mt-24 rounded-2xl border border-border bg-card p-4 sm:p-5 dark:[&_p]:text-slate-300 dark:[&_select]:bg-card dark:[&_.bg-slate-50]:bg-muted dark:[&_.text-blue-700]:text-blue-300" data-testid="service-path-panel">
      <h2 className="text-lg font-bold">كيف تريد تشغيل {selected.titleAr}؟</h2>
      <p className="mt-2 text-sm leading-7 text-slate-600">{selected.descriptionAr}</p>
      {selected.detectedProviderIntegrationId&&<p className="mt-2 text-sm text-blue-800">لديك إعداد مصدر سابق لهذه الخدمة. يمكنك متابعة ربطه واستكمال النواقص من HRB.</p>}
      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <button type="button" data-testid="link-existing-path" onClick={()=>setEditingExisting(true)}
          className="min-h-12 rounded-full border border-blue-600 px-4 py-3 font-bold text-blue-700">اربط الموجود</button>
        <button type="button" data-testid="start-hrb-path" disabled={save.isPending||!selected.nativeAllowed}
          onClick={()=>void choose("HRB_NATIVE")}
          className="min-h-12 rounded-full bg-blue-600 px-4 py-3 font-bold text-white disabled:opacity-50">ابدأ من HRB</button>
      </div>
      {!selected.nativeAllowed&&<p role="status" className="mt-3 text-sm text-amber-800">الخدمة الداخلية تحتاج تفعيل الحزمة والصلاحية من مدير المؤسسة.</p>}
      {editingExisting&&<div className="mt-4 space-y-3 rounded-xl bg-slate-50 p-4">
        <label className="block text-sm font-bold">النظام أو المصدر الذي تستخدمه
          <select data-testid="existing-provider-select" value={provider||selected.receipt?.providerIntegrationId||""}
            onChange={e=>setProvider(e.target.value)} className="mt-2 block min-h-12 w-full rounded-xl border bg-white px-3">
            <option value="">اختر المصدر</option>
            {catalog.filter(entry=>selected.providerIds.includes(entry.id)).map(entry=><option key={entry.id} value={entry.id}>{entry.nameAr}</option>)}
          </select>
        </label>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={complete} disabled={!selected.nativeAllowed} onChange={e=>setComplete(e.target.checked)} data-testid="complete-with-hrb" />
          استخدم الموجود وأكمل النواقص من HRB
        </label>
        <button type="button" data-testid="save-existing-path" disabled={save.isPending||!(provider||selected.receipt?.providerIntegrationId)}
          onClick={()=>void choose("LINK_EXISTING")} className="min-h-12 rounded-xl bg-blue-600 px-4 py-3 font-bold text-white disabled:opacity-50">حفظ ومتابعة الربط</button>
      </div>}
      {notice&&<p role="status" data-testid="path-save-notice" className="mt-3 text-sm text-blue-800">{notice}</p>}
      {selected.receipt&&<div className="mt-4 rounded-xl border p-4 text-sm" data-testid="saved-service-path">
        <p>المسار المحفوظ: {selected.receipt.executionPath==="HRB_NATIVE"?"HRB":selected.receipt.executionPath==="HYBRID"?"الموجود مع استكمال HRB":"المصدر الموجود"}</p>
        <p className="mt-2">{FABRIC_STATE_LABELS[selected.state]}</p>
        {selected.nativeAllowed&&<Link to={selected.nativePath} data-testid="native-service-workspace" className="mt-3 inline-flex min-h-11 items-center rounded-xl border px-4 font-bold text-blue-700">{selected.nativeLabelAr}</Link>}
      </div>}
      <p className="mt-3 text-sm leading-7 text-slate-500">{selected.nativeLimitAr}</p>
    </div>}
  </section>;
}
