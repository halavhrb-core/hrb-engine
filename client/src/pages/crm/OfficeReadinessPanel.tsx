import { OfficeWorkAgentPanel } from "@/components/work-agents/WorkAgentPanels";
import { SERVICES } from "@shared/office-services.mjs";
import { useState } from "react";
import { RULES, evaluateReadiness, deadlineAlert, calculateOfficeQuote, formatHalalas } from "@shared/office-readiness.mjs";
import type { Answer, Phase, QuoteInput, Check } from "@shared/office-readiness.mjs";
const cls="w-full rounded-lg border border-border bg-background p-2 text-sm";
const emptyQuote:QuoteInput={government:"",office:"",officeTax:"",sourceNote:"",quotedOn:"",validUntil:""};
function riyadhDay(){const p=new Intl.DateTimeFormat("en-GB",{timeZone:"Asia/Riyadh",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(new Date());return ["year","month","day"].map(k=>p.find(x=>x.type===k)?.value??"").join("-");}
const statusText={NOT_COVERED:"تحتاج الخدمة تحققاً يدوياً",BLOCKED:"توجد نواقص تمنع اكتمال القائمة",NEEDS_REVIEW:"بيانات أو نطاق غير متحقق",LOCAL_CHECKLIST_COMPLETE:"اكتملت القائمة بحسب إفادات المشغل فقط"};
const checkText:Record<Check["status"],string>={UNKNOWN:"غير متحقق",DEFERRED:"مرحلة الاستكمال",NOT_APPLICABLE_DECLARED:"لا ينطبق حسب إفادة المشغل",SCOPE_UNKNOWN:"حدد انطباق الشرط",DECLARED_MET:"مستوفى حسب الإفادة",MISSING:"غير مستوفى"};
const alertText={UNKNOWN:"أدخل تاريخاً صحيحاً من المصدر",OVERDUE:"تاريخ الاستحقاق مضى",TODAY:"الاستحقاق اليوم",URGENT:"عاجل خلال أسبوع",UPCOMING:"خلال 30 يوماً",LATER:"لاحقاً"};
const quoteText={UNCONFIRMED:"غير مؤكد",EXPIRED:"انتهت صلاحية الإفادة",OPERATOR_DECLARED_CURRENT:"إفادة سارية حسب إدخال المشغل، لم تتحقق HRB من الجهة"};
const fields:readonly [keyof QuoteInput,string,string][]=[["government","الرسوم الحكومية من الإفادة (ريال)","text"],["office","أتعاب المكتب (ريال)","text"],["officeTax","ضريبة الأتعاب المدخلة (ريال، صفر إذا ثبت عدم الانطباق)","text"],["sourceNote","مرجع مصدر السعر دون بيانات شخصية","text"],["quotedOn","تاريخ الإفادة","date"],["validUntil","انتهاء صلاحية الإفادة كما في المصدر","date"]];
function Choice({value,onChange,label}:{value:Answer;onChange:(v:Answer)=>void;label:string}){return <select aria-label={label} className={cls} value={value} onChange={e=>onChange(e.target.value as Answer)}><option value="unknown">غير متحقق</option><option value="yes">نعم</option><option value="no">لا</option></select>;}
export default function OfficeReadinessPanel({serviceId}:{serviceId?:string}){
 const [phase,setPhase]=useState<Phase>("prepare");
 const [facts,setFacts]=useState<Record<string,Answer>>({});
 const [scope,setScope]=useState<Record<string,Answer>>({});
 const [quote,setQuote]=useState<QuoteInput>(emptyQuote);
 const [due,setDue]=useState("");
 const [dueType,setDueType]=useState("إقامة");
 const rule=RULES.find(r=>r.id===serviceId);
 const result=evaluateReadiness(serviceId??"",phase,facts,scope);
 const today=riyadhDay(),fees=calculateOfficeQuote(quote,today),alert=deadlineAlert(due,today);
 function clear(){setFacts({});setScope({});setQuote(emptyQuote);setDue("");setDueType("إقامة");setPhase("prepare");}
 return <section className="space-y-4 rounded-xl border border-border p-4" aria-labelledby="office-readiness-heading">
 <header><h3 id="office-readiness-heading" className="text-lg font-bold">مدقق جاهزية المعاملة — P0</h3><p className="mt-1 text-xs text-muted-foreground">تقييم محلي من إفادات المشغل؛ لا تحقق حكومي أو اعتماد دفع. لا يحفظ هذا النموذج بيانات العميل.</p></header>
 {rule?<><div className="grid gap-3 sm:grid-cols-2"><p className="font-medium">{rule.title}</p><label className="text-sm">مرحلة المعاملة<select className={cls} value={phase} onChange={e=>setPhase(e.target.value as Phase)}><option value="prepare">تحضير قبل الدفع</option><option value="final">مراجعة الاستكمال النهائي</option></select></label></div>
 <a className="inline-block text-sm underline" href={rule.source} rel="noopener noreferrer" target="_blank">دليل الخدمة — روجع بتاريخ {rule.reviewedOn}</a>
 <div className="grid gap-2 sm:grid-cols-2">{rule.contexts.map(c=><label key={c.id} className="rounded-lg border p-2 text-xs">{c.label}<Choice label={c.label} value={scope[c.id]??"unknown"} onChange={v=>{setScope(s=>({...s,[c.id]:v}));setFacts(f=>{const n={...f};for(const g of rule.gates){if(g.when===c.id)delete n[g.id];}return n;});}}/></label>)}</div>
 <p role="status" className="rounded-lg border p-3 font-medium">{statusText[result.status]} — نواقص {result.blocked.length}، بحاجة للتحقق {result.missing.length}</p>
 <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">{result.checks.map(c=><div key={c.id} className="space-y-1 rounded-lg border p-3 text-xs"><p className="font-medium">{c.label}</p><p className="text-muted-foreground">{c.kind==="OFFICIAL_GUIDE"?"دليل الجهة":"ضابط تحضير داخلي"} · {checkText[c.status]}</p>{c.source&&<a href={c.source} rel="noopener noreferrer" target="_blank" className="underline">المصدر</a>}{!["DEFERRED","NOT_APPLICABLE_DECLARED","SCOPE_UNKNOWN"].includes(c.status)&&<Choice label={c.label} value={facts[c.id]??"unknown"} onChange={v=>setFacts(f=>({...f,[c.id]:v}))}/>}</div>)}</div></>:<p className="text-sm text-muted-foreground">{serviceId==="investment"||serviceId==="investment-entrepreneur"?"راجع مدقق التسجيل الريادي المتخصص أعلاه؛ يختص بالمؤسس الفرد المقيم. الحالات الأخرى تحتاج مراجعة.":"لم يُعتمد قالب اعتماديات لهذه الخدمة بعد؛ لا تستخدم قائمة خدمة أخرى نيابة عنها."}</p>}
 <div className="grid gap-4 lg:grid-cols-2"><div className="space-y-2 rounded-lg border p-3"><h4 className="font-bold">حاسبة الرسوم وأتعاب المكتب</h4><p className="text-xs text-muted-foreground">لا تعرفة مخمنة. المبلغ غير المدخل يبقى مجهولاً. استخدم الأرقام الإنجليزية ولا تدخل بيانات دفع أو عميل.</p>{fields.map(([key,label,type])=><label key={key} className="block text-xs">{label}<input type={type} className={cls} value={quote[key]} maxLength={key==="sourceNote"?120:undefined} onChange={e=>setQuote(q=>({...q,[key]:e.target.value}))}/></label>)}<p className="text-sm">الحكومي: {formatHalalas(fees.governmentHalalas)} | الأتعاب: {formatHalalas(fees.officeHalalas)} | الضريبة: {formatHalalas(fees.officeTaxHalalas)}</p><p className="font-bold">الإجمالي المبدئي: {formatHalalas(fees.totalHalalas)} ريال</p><p className="text-xs">{quoteText[fees.quoteStatus]} — الدفع غير مفعل.</p></div>
 <div className="space-y-2 rounded-lg border p-3"><h4 className="font-bold">تنبيه استحقاق وثيقة أو التزام</h4><label className="block text-xs">نوع الالتزام<select className={cls} value={dueType} onChange={e=>setDueType(e.target.value)}>{["إقامة","رخصة عمل","تأكيد سنوي للسجل","ترخيص","عقد","مهلة رسمية أخرى"].map(v=><option key={v}>{v}</option>)}</select></label><label className="block text-xs">تاريخ الاستحقاق الميلادي كما في المصدر<input type="date" className={cls} value={due} onChange={e=>setDue(e.target.value)}/></label><p className="text-xs text-muted-foreground">تاريخ الفحص في الرياض: {today}. لا يستنتج المحرك تاريخاً نظامياً من تاريخ الإصدار.</p><p role="status" className="font-medium">{dueType}: {alertText[alert.status]}{alert.days!==null?" ("+alert.days+" يوم)":""}</p><p className="text-xs">تنبيه لحظي داخل النموذج فقط؛ الحفظ والإشعارات المجدولة متبقية.</p></div></div>
 <OfficeWorkAgentPanel key={serviceId} service={SERVICES.find(s=>s.id===serviceId)} readiness={result} quote={fees} alert={alert}/>
 <button type="button" onClick={clear} className="rounded-lg border px-3 py-2 text-sm">مسح بيانات المدقق</button></section>;
}
