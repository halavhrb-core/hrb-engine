// Office P0: deterministic local previews; operator declarations only.
const H="https://www.hrsd.gov.sa/ministry-services/services/";
const A="https://www.absher.sa/wps/wcm/connect/business/business%2Bportal/eservices%2Buser%2Bguide%2Bar/electronic%2Bservices/services_2_ar";
const MC="https://mc.gov.sa/ar/mediacenter/News/Pages/22-05-25-03.aspx";
const MI="https://mc.gov.sa/ar/mediacenter/News/Pages/22-05-25-02.aspx";
const g=(id,label,source=null,when=null,finalOnly=false)=>({id,label,source,when,finalOnly});
const scope=(id,label)=>({id,label});
const rule=(id,title,source,contexts,gates)=>({id,title,source,reviewedOn:"2026-12-06",contexts,gates});
const WORK=H+"إصدار-و-تجديد-رخص-العمل", TRANS=H+"طلب-نقل-العمالة-الوافدة", CONTRACT=H+"إدارة-العقود", PROF=H+"إدارة-المهن", VISA=H+"طلب-إصدار-التأشيرات", WAGE=H+"رفع-ملف-حماية-الأجور";
export const RULES=[
rule("iqama-renew","تجديد إقامة عامل لدى منشأة",A,[scope("permitRequired","هل رخصة العمل مطلوبة لهذه الوظيفة؟")],[
g("inside","العامل داخل المملكة",A),g("passport","جواز السفر ساري",A),g("notAbsent","العامل غير مسجل متغيباً عن العمل",A),g("insurance","التأمين الطبي للعامل وأسرته مستوفى حسب الحالة",A),g("biometrics","البصمة والصورة مستوفيتان حسب الحالة",A),g("medical","الفحص الطبي مستوفى بحسب متطلبات الخدمة",A),g("permit","رخصة العمل سارية",A,"permitRequired"),g("traffic","المخالفات المرورية المطلوبة مسددة أو لا توجد",A),g("fees","رسوم الإقامة والغرامات المستحقة مسددة",A,null,true)]),
rule("work-permit","إصدار أو تجديد رخصة عمل",WORK,[scope("renewing","هل المعاملة تجديد رخصة قائمة؟")],[g("notRed","المنشأة ليست في النطاق الأحمر",WORK),g("renewalWindow","التجديد ضمن النافذة المسموحة للحالة",WORK,"renewing"),g("workerEligibility","أهلية العامل لهذه الرخصة متحققة في قوى"),g("fees","مبلغ سداد الرخصة الفعلي مسدد",WORK,null,true)]),
rule("labor-transfer","نقل خدمات موظف وافد",TRANS,[],[g("path","مسار قوى مطابق لحالة العامل والمنشأة"),g("offer","عرض العمل أو مستندات المسار جاهزة"),g("eligibility","القيود والأهلية للمسار متحققة في قوى"),g("consent","موافقة العامل وأي موافقات أو إشعار لازمة للمسار مستوفاة",null,null,true),g("decision","نتيجة قوى المطلوبة للاستكمال لدى الجهة التالية مثبتة",null,null,true)]),
rule("labor-contract","إنشاء وتوثيق عقد عمل",CONTRACT,[],[g("draft","مسودة العقد والبيانات الحقيقية مراجعة"),g("employerConsent","موافقة المنشأة مثبتة في قوى",CONTRACT,null,true),g("employeeConsent","موافقة الموظف مثبتة في قوى",CONTRACT,null,true)]),
rule("profession-change","تغيير أو تصحيح مهنة",PROF,[scope("licenseRequired","هل المهنة تتطلب شهادة مزاولة؟")],[g("entity","المنشأة قائمة وتراخيصها سارية",PROF),g("band","الكيان أخضر أو بلاتيني",PROF),g("occupation","المهنة مطابقة للعمل الفعلي وغير مقصورة على السعوديين",PROF),g("license","شهادة المزاولة المطلوبة سارية",PROF,"licenseRequired"),g("notTransferring","العامل ليس بانتظار نقل الخدمة",PROF),g("noDuplicate","لا يوجد طلب تغيير مهنة تحت التنفيذ للعامل",PROF),g("noExit","لا توجد تأشيرة خروج نهائي صادرة للعامل",PROF)]),
rule("work-visa","إصدار تأشيرة عمل",VISA,[scope("crRequired","هل النشاط يستوجب سجلاً تجارياً؟")],[g("active","المنشأة قائمة",VISA),g("cr","السجل التجاري نشط",VISA,"crRequired"),g("permits","رخص العمل بمنشآت الرقم الموحد مستوفاة",VISA),g("wages","الالتزام بحماية الأجور مستوفى",VISA),g("activity","النشاط مؤهل لنوع التأشيرة المختار",VISA),g("balance","الرصيد المتاح والرسوم ونوع التأشيرة مراجعة في قوى")]),
rule("wage-protection","رفع ملف حماية الأجور",WAGE,[],[g("file","ملف الأجور للفترة الصحيحة جاهز وفق مدد والبنك",WAGE),g("reviewed","مطابقة الأجور والموظفين والفترة"),g("noDuplicate","تم التحقق من عدم تكرار رفع الملف للفترة")]),
rule("annual-cr-company","التأكيد السنوي لسجل شركة",MC,[scope("foreign","هل الشركة أجنبية وينطبق شرط التسجيل الاستثماري؟")],[g("active","السجل التجاري نشط",MC),g("investment30","التسجيل الاستثماري ساري لمدة لا تقل عن 30 يوماً وفق دليل الخدمة",MC,"foreign"),g("due","موعد التأكيد ومتطلبات تحديث البيانات تحققت من منصة الأعمال")]),
rule("annual-cr-individual","التأكيد السنوي لسجل مؤسسة فردية",MI,[scope("foreign","هل المؤسسة أجنبية وينطبق شرط التسجيل الاستثماري؟")],[g("active","السجل التجاري نشط",MI),g("age","العمر لا يقل عن 18 سنة",MI),g("notGovernmentEmployee","المالك ليس موظفاً حكومياً",MI),g("investment90","التسجيل الاستثماري ساري لمدة لا تقل عن 90 يوماً وفق دليل الخدمة",MI,"foreign"),g("due","موعد التأكيد ومتطلبات الصفة الخاصة تحققت من منصة الأعمال")])
];
const tri=v=>v==="yes"||v==="no"?v:"unknown";
const auth=g("authorized","الصفة والتفويض لهذه الخدمة موثقان لدى المشغل");
const finalReview=g("portalReview","المتطلبات الحالية للمعاملة تمت مراجعتها في البوابة المختصة",null,null,true);
export function evaluateReadiness(id,phase="prepare",facts={},applicability={}){
 const base={governmentVerified:false,governmentSubmission:false,paymentAuthorized:false};
 const r=RULES.find(x=>x.id===id);
 if(!r||!["prepare","final"].includes(phase))return {...base,status:"NOT_COVERED",checks:[],missing:[],blocked:[],deferred:[]};
 const checks=[auth,...r.gates,finalReview].map(x=>{
 let status;
 if(x.finalOnly&&phase==="prepare")status="DEFERRED";
 else if(x.when&&tri(applicability?.[x.when])==="no")status="NOT_APPLICABLE_DECLARED";
 else if(x.when&&tri(applicability?.[x.when])==="unknown")status="SCOPE_UNKNOWN";
 else status={yes:"DECLARED_MET",no:"MISSING",unknown:"UNKNOWN"}[tri(facts?.[x.id])];
 return {...x,status,kind:x.source?"OFFICIAL_GUIDE":"OFFICE_CONTROL"};
 });
 const blocked=checks.filter(x=>x.status==="MISSING"),missing=checks.filter(x=>["UNKNOWN","SCOPE_UNKNOWN"].includes(x.status)),deferred=checks.filter(x=>x.status==="DEFERRED");
 return {...base,status:blocked.length?"BLOCKED":missing.length?"NEEDS_REVIEW":"LOCAL_CHECKLIST_COMPLETE",checks,missing,blocked,deferred};
}
// Gregorian dates from a stated source; no inference of legal deadlines.
export function dayNumber(s){
 if(typeof s!=="string"||!/^\d{4}-\d{2}-\d{2}$/.test(s))return null;
 const [y,m,d]=s.split("-").map(Number);if(y<1900||y>9999)return null;
 const dt=new Date(Date.UTC(y,m-1,d));
 return dt.getUTCFullYear()===y&&dt.getUTCMonth()===m-1&&dt.getUTCDate()===d?Math.floor(dt.getTime()/86400000):null;
}
export function deadlineAlert(due,asOf){
 const a=dayNumber(due),b=dayNumber(asOf);if(a===null||b===null)return {status:"UNKNOWN",days:null,automaticNotice:false};
 const days=a-b;
 return {status:days<0?"OVERDUE":days===0?"TODAY":days<=7?"URGENT":days<=30?"UPCOMING":"LATER",days,automaticNotice:false};
}
export function sarToHalalas(s){
 if(typeof s!=="string"||!/^\d{1,12}(\.\d{1,2})?$/.test(s.trim()))return null;
 const [w,f=""]=s.trim().split(".");const n=Number(w)*100+Number(f.padEnd(2,"0"));
 return Number.isSafeInteger(n)&&n>=0?n:null;
}
export function calculateOfficeQuote(input,asOf){
 const governmentHalalas=sarToHalalas(input?.government),officeHalalas=sarToHalalas(input?.office),officeTaxHalalas=sarToHalalas(input?.officeTax);
 const amounts=[governmentHalalas,officeHalalas,officeTaxHalalas];
 const totalHalalas=amounts.every(x=>x!==null)?amounts.reduce((s,x)=>s+x,0):null;
 const a=dayNumber(asOf),i=dayNumber(input?.quotedOn),e=dayNumber(input?.validUntil);
 const source=typeof input?.sourceNote==="string"&&input.sourceNote.trim().length>=3&&input.sourceNote.trim().length<=120;
 let quoteStatus="UNCONFIRMED";
 if(a!==null&&i!==null&&e!==null&&i<=a&&e>=i&&source&&governmentHalalas!==null)quoteStatus=e<a?"EXPIRED":"OPERATOR_DECLARED_CURRENT";
 return {governmentHalalas,officeHalalas,officeTaxHalalas,totalHalalas:Number.isSafeInteger(totalHalalas)?totalHalalas:null,quoteStatus,governmentVerified:false,paymentAuthorized:false};
}
export function formatHalalas(n){return Number.isSafeInteger(n)&&n>=0?Math.floor(n/100)+"."+String(n%100).padStart(2,"0"):"غير متحقق";}
