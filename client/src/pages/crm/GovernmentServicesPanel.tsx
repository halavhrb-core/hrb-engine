import ResidentInvestmentReadiness from "./ResidentInvestmentReadiness";
import OfficeReadinessPanel from "./OfficeReadinessPanel";
import { useMemo, useState } from "react";
import { FileCheck2, ExternalLink, Search, ClipboardList } from "lucide-react";
import { SERVICES, GROUPS, searchServices, attachmentCheck, planCase, buildDraft, reviewReceipt } from "@shared/office-services.mjs";
import type { Facts, Answer, Group } from "@shared/office-services.mjs";
const initial:Facts={goal:"legacy-birth",person:"unknown",employer:"unknown",paperBirth:"unknown",digitalBirth:"unknown",newBirthNotice:"unknown",newbornWindow:"unknown",hasChildId:"unknown",pendingCivil:"unknown",dependentPending:"unknown",campaign:"unknown"};
const choiceClass="w-full rounded-lg border border-border bg-background p-2 text-sm";
const phaseLabel={NOW:"ابدأ الآن",PARALLEL:"بالتوازي",REVIEW:"مراجعة قبل الاستكمال"};
const verificationLabel={GUIDE:"دليل رسمي",OBSERVED:"مسار مرصود",PORTAL_ONLY:"بوابة فقط — المتطلبات تحتاج تحققاً"};
const answerFields:readonly [keyof Pick<Facts,"paperBirth"|"digitalBirth"|"newBirthNotice"|"newbornWindow"|"hasChildId"|"pendingCivil"|"dependentPending"|"campaign">,string][]=[["paperBirth","هل توجد شهادة ميلاد ورقية؟"],["digitalBirth","هل القيد الإلكتروني مؤكد؟"],["newBirthNotice","هل يوجد تبليغ ولادة؟"],["newbornWindow","هل مهلة التسجيل الحديث متحققة؟"],["hasChildId","هل للمولود رقم هوية/إقامة؟"],["pendingCivil","هل يوجد طلب أحوال قيد المعالجة؟"],["dependentPending","هل هناك تابع لم تتم إضافته؟"],["campaign","هل طلب التصحيح الخاص باليمنيين مطلوب؟"]];
export default function GovernmentServicesPanel(){
 const [facts,setFacts]=useState<Facts>(initial);
 const [query,setQuery]=useState("");
 const [group,setGroup]=useState<Group|"all">("all");
 const [selected,setSelected]=useState(SERVICES[0].id);
 const [ref,setRef]=useState("");
 const [receiptStatus,setReceiptStatus]=useState("PENDING");
 const [file,setFile]=useState<{name:string;size:number;type:string}|null>(null);
 const [fileVersion,setFileVersion]=useState(0);
 const [copyMessage,setCopyMessage]=useState("");
 const plan=useMemo(()=>planCase(facts),[facts]);
 const rows=useMemo(()=>searchServices(query,group),[query,group]);
 const svc=SERVICES.find(s=>s.id===selected)??SERVICES[0];
 const check=attachmentCheck(file);
 const receipt=reviewReceipt(ref,receiptStatus);
 const draft=buildDraft(svc.id,ref);
 function pick(id:string){setSelected(id);setCopyMessage("");}
 async function copy(){try{await navigator.clipboard.writeText(draft);setCopyMessage("تم نسخ المسودة.");}catch{setCopyMessage("تعذر النسخ التلقائي؛ حدد النص وانسخه يدوياً.");}}
 return <section dir="rtl" className="mx-4 mt-4 space-y-5 rounded-2xl border border-border bg-card p-4 md:mx-6 md:p-6" aria-labelledby="office-gov-heading">
 <header><h2 id="office-gov-heading" className="flex items-center gap-2 text-xl font-bold"><ClipboardList className="h-5 w-5"/> مركز المعاملات الحكومية</h2><p className="mt-2 text-sm text-muted-foreground">دليل وتحضير ومراجعة محلية. لا يوجد اتصال مباشر أو تنفيذ نيابة عن الجهة الحكومية. لا تُحفظ المرفقات أو الأرقام في هذه النسخة.</p></header>
 <div className="grid gap-5 lg:grid-cols-2">
 <div className="space-y-3 rounded-xl border p-4"><h3 className="font-bold">تقييم الحالة وتحديد المسار</h3>
 <label className="block text-sm">الهدف<select className={choiceClass} value={facts.goal} onChange={e=>setFacts(v=>({...v,goal:e.target.value as Facts["goal"]}))}><option value="legacy-birth">رقمنة شهادة قديمة</option><option value="new-birth">تسجيل مولود حديث</option><option value="dependent">إضافة تابع</option><option value="transfer">نقل خدمات</option><option value="correction">تصحيح أوضاع</option><option value="renewal">تجديد إقامة</option><option value="other">خدمات أخرى</option></select></label>
 <div className="grid grid-cols-2 gap-2"><label className="text-sm">صفة المستفيد<select className={choiceClass} value={facts.person} onChange={e=>setFacts(v=>({...v,person:e.target.value as Facts["person"]}))}><option value="unknown">غير متحقق</option><option value="citizen">مواطن</option><option value="resident">مقيم</option><option value="visitor">زائر</option></select></label><label className="text-sm">نوع صاحب العمل<select className={choiceClass} value={facts.employer} onChange={e=>setFacts(v=>({...v,employer:e.target.value as Facts["employer"]}))}><option value="unknown">غير متحقق</option><option value="company">منشأة</option><option value="household">فرد/عمالة منزلية</option></select></label></div>
 <div className="grid gap-2 sm:grid-cols-2">{answerFields.map(([key,label])=><label key={key} className="text-xs">{label}<select className={choiceClass} value={facts[key]} onChange={e=>setFacts(v=>({...v,[key]:e.target.value as Answer}))}><option value="unknown">غير متحقق</option><option value="yes">نعم</option><option value="no">لا</option></select></label>)}</div>
 <button type="button" className="rounded-lg border px-3 py-2 text-sm" onClick={()=>{setFacts(initial);setRef("");setFile(null);setFileVersion(v=>v+1);setReceiptStatus("PENDING");setCopyMessage("");}}>مسح بيانات الجلسة</button>
 </div>
 <div className="space-y-3 rounded-xl border p-4"><h3 className="font-bold">خطة الإجراءات المقترحة</h3>
 {plan.steps.length===0&&<p className="text-sm text-muted-foreground">أكمل بيانات الحالة أو اختر من الدليل.</p>}
 {plan.steps.map(s=><button type="button" key={s.id} onClick={()=>pick(s.id)} className="block w-full rounded-lg border p-3 text-right hover:bg-muted"><span className="text-xs font-medium text-primary">{phaseLabel[s.phase]}</span><p className="font-medium">{SERVICES.find(x=>x.id===s.id)?.title}</p><p className="text-xs text-muted-foreground">{s.reason}</p></button>)}
 {plan.warnings.map(w=><p key={w} className="rounded-lg border border-amber-500/30 bg-amber-500/5 p-2 text-xs leading-relaxed">{w}</p>)}</div></div>
 <div className="space-y-3 rounded-xl border p-4"><h3 className="flex items-center gap-2 font-bold"><Search className="h-4 w-4"/> دليل الخدمات ({SERVICES.length})</h3>
 <div className="grid gap-2 sm:grid-cols-2"><input aria-label="البحث في الخدمات" placeholder="بحث: ميلاد، إقامة، نقل..." className={choiceClass} value={query} onChange={e=>setQuery(e.target.value)}/><select aria-label="قطاع الخدمة" className={choiceClass} value={group} onChange={e=>setGroup(e.target.value as Group|"all")}><option value="all">جميع القطاعات</option>{Object.entries(GROUPS).map(([id,label])=><option key={id} value={id}>{label}</option>)}</select></div>
 <div className="grid max-h-72 gap-2 overflow-y-auto sm:grid-cols-2">{rows.map(s=><button type="button" key={s.id} onClick={()=>pick(s.id)} aria-pressed={s.id===selected} className={"rounded-lg border p-3 text-right "+(s.id===selected?"border-primary bg-primary/5":"hover:bg-muted")}><p className="text-sm font-medium">{s.title}</p><p className="mt-1 text-xs text-muted-foreground">{verificationLabel[s.verification]}</p></button>)}</div>{rows.length===0&&<p className="text-sm">لا توجد نتائج مطابقة.</p>}</div>
 <div className="grid gap-4 lg:grid-cols-2"><div className="space-y-3 rounded-xl border p-4"><h3 className="font-bold">{svc.title}</h3><p className="text-sm">{svc.route}</p><p className="text-xs text-muted-foreground">الفئة: {svc.audience} | {verificationLabel[svc.verification]}</p><p className="text-sm leading-relaxed">{svc.note}</p>{svc.docs.length>0&&<p className="text-xs">مستندات تحضير (تتحقق من القائمة النهائية في الجهة): {svc.docs.join("، ")}</p>}<div className="flex flex-wrap gap-2"><a href={svc.portal} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 rounded-lg bg-primary px-3 py-2 text-sm text-primary-foreground"><ExternalLink className="h-4 w-4"/> فتح البوابة الرسمية</a><a href={svc.source} target="_blank" rel="noopener noreferrer" className="rounded-lg border px-3 py-2 text-sm">المصدر</a></div>
 <label className="block text-sm">رقم معاملة سابق (اختياري؛ محلي فقط)<input className={choiceClass} maxLength={32} value={ref} onChange={e=>{setRef(e.target.value);setCopyMessage("");}}/></label>
 <textarea aria-label="مسودة الطلب" readOnly value={draft} className="min-h-28 w-full rounded-lg border bg-background p-3 text-sm"/>
 <button type="button" onClick={copy} className="rounded-lg border px-3 py-2 text-sm">نسخ المسودة</button><p role="status" className="text-xs">{copyMessage}</p></div>
 <div className="space-y-3 rounded-xl border p-4"><h3 className="flex items-center gap-2 font-bold"><FileCheck2 className="h-4 w-4"/> فحص المرفق وإفادة المعاملة</h3><p className="text-xs text-muted-foreground">فحص اسم وحجم ونوع ملف تحسين وفق الحد المرصود. لا يُرفع الملف إلى HRB ولا يُفحص محتواه أو أصالته.</p><input key={fileVersion} type="file" accept=".pdf,.jpg,.jpeg,.png" className="w-full text-sm" onChange={e=>{const f=e.target.files?.[0];setFile(f?{name:f.name,size:f.size,type:f.type}:null);}}/>
 {file&&<div className="space-y-1 text-sm"><p className="break-all">{file.name} — {Math.ceil(file.size/1024)} KB</p><p>{check.ok?"اجتاز الفحص الشكلي فقط.":"المرفق يحتاج تصحيحاً."}</p>{check.errors.map(x=><p key={x} className="text-xs text-red-600">{x}</p>)}{check.safeName&&<p className="text-xs">اسم مقترح: {check.safeName}</p>}<button type="button" className="rounded border px-2 py-1 text-xs" onClick={()=>{setFile(null);setFileVersion(v=>v+1);}}>إزالة الاختيار</button></div>}
 <label className="block text-sm">حالة صرّح بها المستخدم<select className={choiceClass} value={receiptStatus} onChange={e=>setReceiptStatus(e.target.value)}><option value="PENDING">قيد المعالجة</option><option value="SUBMITTED">تم التقديم بحسب المستخدم</option><option value="REJECTED">مرفوض بحسب المستخدم</option><option value="ACCEPTED">مقبول بحسب المستخدم</option></select></label>
 <p className="text-xs text-muted-foreground">{receipt.valid?"صيغة الرقم مقبولة شكلياً؛ لا يوجد تحقق حكومي أو حفظ دائم.":"أدخل رقم مرجع صالح شكلياً عند وجوده."}</p>
 <p className="text-xs font-medium">فتح البوابة أو اختيار حالة لا يعني قبول الطلب، ولا ينتج عنه دفع أو إعفاء.</p></div></div>
 {(selected === "investment" || selected === "investment-entrepreneur") && <ResidentInvestmentReadiness key={selected} />}
 <OfficeReadinessPanel key={selected} serviceId={selected}/>
 </section>;
}
