// Reusable work units for existing private agent identities. No external calls by default.
export const PROFILES={
  "ledger": {
    "agentId": "accounting",
    "support": [
      "inventory",
      "smart-capture",
      "integrations",
      "quality-review"
    ],
    "mode": "WORK_NOT_CHAT",
    "references": [
      "docs/integrations/ACCOUNTING_INTEGRATION_CONTRACT.md",
      "shared/accounting-decision-gates.ts"
    ]
  },
  "office": {
    "agentId": "saudi-compliance",
    "support": [
      "customer-onboarding",
      "integrations",
      "market-research",
      "quality-review",
      "coordinator"
    ],
    "mode": "WORK_NOT_CHAT",
    "references": [
      "shared/office-services.mjs",
      "shared/office-readiness.mjs",
      "docs/compliance/SAUDI_REAL_DATA_GO_LIVE_GATE.md"
    ]
  }
};
export const TOPICS={
  "accounting": "المعايير المحاسبية المنشآت الصغيرة والمتوسطة",
  "tax": "الزكاة ضريبة القيمة المضافة اللوائح والأدلة",
  "invoice": "الفوترة الإلكترونية المواصفات الفنية",
  "laws": "الأنظمة واللوائح والقرارات",
  "trade": "السجل التجاري التأكيد السنوي",
  "labor": "رخص العمل نقل الخدمات العقود",
  "customs": "التعرفة الجمركية الاستيراد التصدير",
  "brokers": "دليل المخلصين الجمركيين الرخص المنافذ",
  "investment": "التسجيل الاستثماري ريادة الأعمال",
  "residency": "خدمات المقيمين والجوازات",
  "licensing": "التراخيص التجارية البلدية",
  "procurement": "المنافسات والمشتريات الحكومية",
  "privacy": "حماية البيانات الشخصية"
};
export const SOURCES=[
  {
    "id": "gazette",
    "label": "أم القرى",
    "url": "https://uqn.gov.sa/",
    "host": "uqn.gov.sa",
    "topics": [
      "laws",
      "tax",
      "trade",
      "labor",
      "customs",
      "investment"
    ],
    "authority": "REFERENCE_CANDIDATE"
  },
  {
    "id": "boe",
    "label": "هيئة الخبراء – الأنظمة السعودية",
    "url": "https://laws.boe.gov.sa/",
    "host": "laws.boe.gov.sa",
    "topics": [
      "laws",
      "tax",
      "trade",
      "labor",
      "customs",
      "investment",
      "privacy"
    ],
    "authority": "REFERENCE_CANDIDATE"
  },
  {
    "id": "zatca",
    "label": "هيئة الزكاة والضريبة والجمارك",
    "url": "https://zatca.gov.sa/ar/Pages/default.aspx",
    "host": "zatca.gov.sa",
    "topics": [
      "tax",
      "invoice",
      "customs",
      "brokers"
    ],
    "authority": "REFERENCE_CANDIDATE"
  },
  {
    "id": "vat",
    "label": "لائحة ضريبة القيمة المضافة",
    "url": "https://zatca.gov.sa/ar/RulesRegulations/Taxes/Pages/VATImplementingRegulations.aspx",
    "host": "zatca.gov.sa",
    "topics": [
      "tax",
      "invoice"
    ],
    "authority": "REFERENCE_CANDIDATE"
  },
  {
    "id": "invoice",
    "label": "أدلة الفوترة الإلكترونية",
    "url": "https://zatca.gov.sa/ar/E-Invoicing/Introduction/Guidelines/Pages/default.aspx",
    "host": "zatca.gov.sa",
    "topics": [
      "invoice"
    ],
    "authority": "REFERENCE_CANDIDATE"
  },
  {
    "id": "guides",
    "label": "الأدلة الإرشادية للهيئة",
    "url": "https://zatca.gov.sa/ar/HelpCenter/Guidelines/Pages/default.aspx",
    "host": "zatca.gov.sa",
    "topics": [
      "tax",
      "invoice",
      "customs"
    ],
    "authority": "REFERENCE_CANDIDATE"
  },
  {
    "id": "brokers",
    "label": "دليل المخلصين الجمركيين",
    "url": "https://fasah.zatca.gov.sa/CustomsBrokersDirectory/",
    "host": "fasah.zatca.gov.sa",
    "topics": [
      "customs",
      "brokers"
    ],
    "authority": "REFERENCE_CANDIDATE"
  },
  {
    "id": "fasah",
    "label": "فسح",
    "url": "https://www.fasah.sa/",
    "host": "www.fasah.sa",
    "topics": [
      "customs",
      "brokers"
    ],
    "authority": "REFERENCE_CANDIDATE"
  },
  {
    "id": "socpa",
    "label": "الهيئة السعودية للمراجعين والمحاسبين",
    "url": "https://socpa.org.sa/",
    "host": "socpa.org.sa",
    "topics": [
      "accounting",
      "invoice"
    ],
    "authority": "REFERENCE_CANDIDATE"
  },
  {
    "id": "government",
    "label": "المنصة الوطنية للخدمات",
    "url": "https://my.gov.sa/",
    "host": "my.gov.sa",
    "topics": [
      "laws",
      "trade",
      "labor",
      "customs",
      "investment",
      "residency",
      "licensing",
      "procurement"
    ],
    "authority": "REFERENCE_CANDIDATE"
  },
  {
    "id": "business",
    "label": "المركز السعودي للأعمال",
    "url": "https://business.sa/",
    "host": "business.sa",
    "topics": [
      "trade",
      "investment",
      "licensing"
    ],
    "authority": "REFERENCE_CANDIDATE"
  },
  {
    "id": "commerce",
    "label": "وزارة التجارة",
    "url": "https://mc.gov.sa/",
    "host": "mc.gov.sa",
    "topics": [
      "trade",
      "licensing"
    ],
    "authority": "REFERENCE_CANDIDATE"
  },
  {
    "id": "hrsd",
    "label": "الموارد البشرية والتنمية الاجتماعية",
    "url": "https://www.hrsd.gov.sa/",
    "host": "www.hrsd.gov.sa",
    "topics": [
      "labor",
      "residency"
    ],
    "authority": "REFERENCE_CANDIDATE"
  },
  {
    "id": "qiwa",
    "label": "قوى",
    "url": "https://www.qiwa.sa/",
    "host": "www.qiwa.sa",
    "topics": [
      "labor",
      "residency"
    ],
    "authority": "REFERENCE_CANDIDATE"
  },
  {
    "id": "musaned",
    "label": "مساند",
    "url": "https://www.musaned.com.sa/",
    "host": "www.musaned.com.sa",
    "topics": [
      "labor"
    ],
    "authority": "REFERENCE_CANDIDATE"
  },
  {
    "id": "absher",
    "label": "أبشر",
    "url": "https://www.absher.sa/",
    "host": "www.absher.sa",
    "topics": [
      "residency"
    ],
    "authority": "REFERENCE_CANDIDATE"
  },
  {
    "id": "muqeem",
    "label": "مقيم",
    "url": "https://muqeem.sa/",
    "host": "muqeem.sa",
    "topics": [
      "residency"
    ],
    "authority": "REFERENCE_CANDIDATE"
  },
  {
    "id": "misa",
    "label": "وزارة الاستثمار",
    "url": "https://misa.gov.sa/",
    "host": "misa.gov.sa",
    "topics": [
      "investment"
    ],
    "authority": "REFERENCE_CANDIDATE"
  },
  {
    "id": "balady",
    "label": "بلدي",
    "url": "https://balady.gov.sa/",
    "host": "balady.gov.sa",
    "topics": [
      "licensing"
    ],
    "authority": "REFERENCE_CANDIDATE"
  },
  {
    "id": "gosi",
    "label": "التأمينات الاجتماعية",
    "url": "https://www.gosi.gov.sa/",
    "host": "www.gosi.gov.sa",
    "topics": [
      "labor"
    ],
    "authority": "REFERENCE_CANDIDATE"
  },
  {
    "id": "etimad",
    "label": "اعتماد",
    "url": "https://portal.etimad.sa/",
    "host": "portal.etimad.sa",
    "topics": [
      "procurement"
    ],
    "authority": "REFERENCE_CANDIDATE"
  },
  {
    "id": "monshaat",
    "label": "منشآت",
    "url": "https://www.monshaat.gov.sa/",
    "host": "www.monshaat.gov.sa",
    "topics": [
      "trade",
      "investment"
    ],
    "authority": "REFERENCE_CANDIDATE"
  },
  {
    "id": "sdaia",
    "label": "سدايا",
    "url": "https://sdaia.gov.sa/",
    "host": "sdaia.gov.sa",
    "topics": [
      "privacy",
      "accounting"
    ],
    "authority": "REFERENCE_CANDIDATE"
  },
  {
    "id": "najiz",
    "label": "ناجز",
    "url": "https://najiz.sa/",
    "host": "najiz.sa",
    "topics": [
      "laws"
    ],
    "authority": "REFERENCE_CANDIDATE"
  },
  {
    "id": "x",
    "label": "إكس",
    "url": "https://x.com/",
    "host": "x.com",
    "topics": [
      "laws",
      "tax",
      "invoice",
      "trade",
      "labor",
      "customs",
      "brokers",
      "investment",
      "residency",
      "licensing",
      "procurement",
      "accounting",
      "privacy"
    ],
    "authority": "DISCOVERY_ONLY"
  }
];
export function day(s){if(typeof s!=="string"||!/^\d{4}-\d{2}-\d{2}$/.test(s))return false;const n=Date.parse(s+"T00:00:00Z");return Number.isFinite(n)&&new Date(n).toISOString().slice(0,10)===s;}

export function halalas(x){const s=String(x??"").trim().replace(/[٠-٩]/g,c=>String("٠١٢٣٤٥٦٧٨٩".indexOf(c))).replace(/[۰-۹]/g,c=>String("۰۱۲۳۴۵۶۷۸۹".indexOf(c))).replace("٫",".");if(!/^\d{1,10}(\.\d{1,2})?$/.test(s))return null;const [a,b=""]=s.split(".");const v=Number(a)*100+Number(b.padEnd(2,"0"));return v>0&&Number.isSafeInteger(v)?v:null;}

export function parseTsv(s){
  if(typeof s!=="string"||s.length>200000)return {rows:[],errors:["FILE_LIMIT"]};
  const lines=s.replace(/^\uFEFF/,"").split(/\r\n?|\n/);
  const first=lines.findIndex(x=>x.trim());
  if(first===-1)return {rows:[],errors:[]};
  if(lines[first].trim()!=="id\tcustomer\tkind\tamount\tdate\tdue")return {rows:[],errors:["HEADER_REQUIRED"]};
  const rows=[],errors=[];
  let count=0;
  for(let i=first+1;i<lines.length;i++){
    if(!lines[i].trim())continue;
    if(++count>500)return {rows:[],errors:["ROW_LIMIT"]};
    const p=lines[i].split("\t").map(x=>x.trim());
    if(p.length!==6){errors.push("COLUMN_COUNT:"+(i+1));continue}
    const [id,customer,kind,amount,date,due]=p;
    if(!id||!kind||!amount||!date||(!customer&&["cash_advance","debt","collection"].includes(kind))){
      errors.push("MISSING_FIELD:"+(i+1));continue
    }
    rows.push({id,customer,kind,amount,date,due});
  }
  return {rows,errors};
}

export function analyzeLedger(rows,asOf){const totals={debt:0,cash_advance:0,collection:0,income:0,expense:0,outstanding:0,unallocated:0,cashNet:0,netPosition:0};if(!Array.isArray(rows)||rows.length>500||!day(asOf))return {status:"BLOCKED",accepted:[],customers:[],issues:["INVALID_SCOPE"],tasks:[],totals,posted:false};const issues=[],map=new Map(),tasks=[];for(let i=0;i<rows.length;i++){const r=rows[i]??{},id=String(r.id??"").trim(),customer=String(r.customer??"").trim(),kind=r.kind,amount=halalas(r.amount),date=r.date,due=r.due||"";if(!/^[A-Za-z0-9_-]{1,64}$/.test(id)||customer.length>80||!["debt","cash_advance","collection","income","expense"].includes(kind)||amount===null||!day(date)||date>asOf||(due&&(!day(due)||due<date))||(["debt","cash_advance","collection"].includes(kind)&&!customer)){issues.push("INVALID_ROW:"+(i+1));continue;}const value={id,customer,kind,halalas:amount,date,due},prev=map.get(id);if(!prev)map.set(id,{value,conflict:false});else if(JSON.stringify(prev.value)===JSON.stringify(value))issues.push("REPLAY:"+id);else{prev.conflict=true;issues.push("CONFLICT:"+id);}}
const accepted=[...map.values()].filter(x=>!x.conflict).map(x=>x.value),clients=new Map();for(const r of accepted){totals[r.kind]+=r.halalas;if(["debt","cash_advance","collection"].includes(r.kind)){const c=clients.get(r.customer)??{customer:r.customer,debt:0,cash_advance:0,collection:0,outstanding:0,unallocated:0,possibleOverdue:0};c[r.kind]+=r.halalas;if((r.kind==="debt"||r.kind==="cash_advance")&&r.due&&r.due<asOf)c.possibleOverdue++;clients.set(r.customer,c);}}
for(const c of clients.values()){c.outstanding=Math.max(0,c.debt+c.cash_advance-c.collection);c.unallocated=Math.max(0,c.collection-c.debt-c.cash_advance);totals.outstanding+=c.outstanding;totals.unallocated+=c.unallocated;if(c.outstanding&&c.possibleOverdue)tasks.push({id:"due:"+c.customer,priority:"HIGH",label:"راجع استحقاقات "+c.customer+" وخصص التحصيل على المستندات قبل المطالبة"});if(c.unallocated)tasks.push({id:"credit:"+c.customer,priority:"REVIEW",label:"راجع المقبوضات الزائدة أو الرصيد الافتتاحي: "+c.customer});}totals.cashNet=totals.income+totals.collection-totals.expense-totals.cash_advance;totals.netPosition=totals.cashNet+totals.outstanding-totals.unallocated;const blocked=issues.some(x=>!x.startsWith("REPLAY:"));if(blocked)tasks.unshift({id:"repair",priority:"HIGH",label:"صحح السجلات المرفوضة والتعارضات قبل الاعتماد"});return {status:blocked?"BLOCKED":accepted.length?"DRAFT_READY":"EMPTY",accepted,customers:[...clients.values()].sort((a,b)=>b.outstanding-a.outstanding),issues,tasks,totals,posted:false};}

export function officeQueue(service,readiness,quote,alert){const tasks=[];const result={status:"PREPARE",tasks,governmentSubmitted:false,paymentAuthorized:false};if(!service?.id)return {...result,status:"BLOCKED"};const add=(id,priority,label,source=service.source,dependsOn=["source"])=>tasks.push({id,priority,label,source,dependsOn});if(["OVERDUE","TODAY","URGENT"].includes(alert?.status))add("deadline","URGENT","تحقق من المهلة المدخلة فوراً لدى الجهة المختصة",service.source,[]);add("source","HIGH","تحقق من أحدث الشروط وأهلية صاحب الصفة",service.source,[]);if(!readiness||readiness.status==="NOT_COVERED")add("manual","HIGH","أعد قائمة متطلبات خاصة بهذه الخدمة");else for(const c of readiness.checks??[]){if(["UNKNOWN","MISSING","SCOPE_UNKNOWN","DEFERRED"].includes(c.status))add("gate:"+c.id,c.status==="MISSING"?"HIGH":c.status==="DEFERRED"?"FINAL":"REVIEW",c.label,c.source||service.source);}if(service.docs?.length)add("docs","REVIEW","طابق المستندات: "+service.docs.join("، "));if(quote?.quoteStatus!=="OPERATOR_DECLARED_CURRENT"||!Number.isSafeInteger(quote?.totalHalalas))add("quote","HIGH","ثبت الرسوم الحكومية والأتعاب والضريبة من مرجع حديث");add("handoff","FINAL","مراجعة بشرية واستكمال عبر البوابة بصلاحية صاحب الشأن",service.portal,tasks.map(t=>t.id));return result;}

export function sourcePlan(topic){if(!Object.prototype.hasOwnProperty.call(TOPICS,topic))return [];return SOURCES.filter(s=>s.topics.includes(topic)).map(s=>({...s,searchUrl:s.id==="x"?"https://x.com/search?q="+encodeURIComponent(TOPICS[topic]+" السعودية")+"&f=live":"https://www.google.com/search?q="+encodeURIComponent("site:"+s.host+" "+TOPICS[topic])}));}

export function classifyLink(topic,v){if(typeof v!=="string"||v.length>2048||/[\s\\\x00-\x1f\x7f]/.test(v))return "REJECT";const m=/^https:\/\/([a-z0-9.-]+)(?:[/?#]|$)/i.exec(v);if(!m)return "REJECT";const h=m[1].toLowerCase(),s=sourcePlan(topic).find(x=>x.host.replace(/^www\./,"")===h.replace(/^www\./,""));return !s?"REJECT":s.id==="x"?"DISCOVERY_ONLY":"REFERENCE_CANDIDATE";}

const localPins=Object.freeze({
  "accounting": "bca7af663db70ae3ea352f348418d76e0704b0b163d8fadb275175400f079f20",
  "tax": "f237051570556995e5330ccee9be77d2f8c2204dbb06cb51d2f8a2c952a9da0d",
  "invoice": "d8b2a5eb8dac1ca72d2f81615b6218f00b715c3bbc19fba4a3559177b9c42eb6",
  "laws": "d22fc215a9638da2eafd5a5bae2e86c7b35847400f180edb3440545edcf7c96c",
  "trade": "50ef0b9208b9a22e792f5e791aa3cd3f99f2723665e73aba85d38843f889a75c",
  "labor": "5a24789385f57c7ebbd0a8ef76130227449cbd9f9fa50f70d5cc50c6bc6ea439",
  "customs": "77590ab1c5b8d64c7f65cf8d2e846da8d2fcaf73873c48d85c15122d15d21175",
  "brokers": "01e05500cabaae0403c7b49a4b15d51d66e33f202404fa0e75b671eaba3f5b83",
  "investment": "f9629be8ba1c2cb4268e2c9531b1f603e66301e03c0281447030dc849b5c3d2e",
  "residency": "0c49c58a73b2c8ddb33781757455072e1c9217fd586d09c5e85e408128b2bad3",
  "licensing": "b9514195aca2711b7b82ed53a555c89edb310a732244cb3c5f484a227662a50b",
  "procurement": "d1399c34128197553c1aafc5908f790ff222a1d681a640e407d8583f9c0e6ff0",
  "privacy": "3834b6ab9087cc9c409ef6988e326a21196edf952e1ea96cef38d32c7596cc3d"
});
function foldQuery(s){
  return s.normalize('NFKC').replace(/[\u064B-\u065F\u0670\u0640]/gu,'')
    .replace(/[إآأ]/gu,'ا').replace(/ة/gu,'ه').replace(/ى/gu,'ي').toLowerCase();
}
async function localResearch(topic,connector,scope){
  const refuse=status=>({status,results:[],verified:false});
  if(!scope?.tenantId||!scope.agentId||!Object.hasOwn(localPins,topic))return refuse('NOT_AUTHORIZED');
  const query=scope.query??'';
  if(typeof query!=='string'||query.length>300)return refuse('INVALID_QUERY');
  try{
    const row=await connector.search({topic,scope:{tenantId:scope.tenantId,agentId:scope.agentId}});
    const now=Date.now();
    if(!row||row.tenantId!==scope.tenantId||row.agentId!==scope.agentId||
       row.topic!==topic||row.source!=='hrb-topic-'+topic||row.status!=='VERIFIED'||row.verified!==true||
       row.authority!=='HRB_REPOSITORY_ONLY'||typeof row.body!=='string'||row.body.length>200000||
       !Number.isSafeInteger(row.version)||row.version<1||row.sha256!==localPins[topic]||row.revision!==row.sha256||
       !Number.isSafeInteger(row.readAt)||row.readAt<=0||row.readAt>now||
       !Number.isSafeInteger(row.expiresAt)||row.expiresAt<=now)return refuse('NO_VERIFIED_SOURCE');
    const bytes=await globalThis.crypto.subtle.digest('SHA-256',new TextEncoder().encode(row.body));
    const hash=Array.from(new Uint8Array(bytes),v=>v.toString(16).padStart(2,'0')).join('');
    if(hash!==row.sha256)return refuse('HASH_MISMATCH');
    const terms=[...new Set(foldQuery(query).split(/[^\p{L}\p{N}]+/u).filter(Boolean))];
    const seen=new Map(),results=[];
    // Each line is an original repository record. Verify its provenance and
    // distinguish directory entries from service and readiness text.
    for(const line of row.body.split('\n')){
      const {id,path,value}=JSON.parse(line);
      if(typeof value!=='object'||!value)continue;
      const key=path+'#'+id;
      if(seen.has(key)){if(seen.get(key)!==line)return refuse('G4_CONSISTENCY');continue}
      seen.set(key,line);
      const body=JSON.stringify(value),haystack=foldQuery(body);
      if(!terms.every(term=>haystack.includes(term)))continue;
      const title=value.title||value.label||id;
      results.push({url:key,title,classification:'HRB_REPOSITORY_ONLY',sourceId:row.source,sha256:hash,
        readAt:row.readAt,expiresAt:row.expiresAt,version:row.version,originalText:line,
        score:terms.reduce((n,t)=>n+(foldQuery(title).includes(t)?3:1),0),verified:true,externalVerified:false});
    }
    results.sort((a,b)=>b.score-a.score||a.url.localeCompare(b.url,'en'));
    if(!results.length)return refuse('NO_RESULTS');
    return {status:'VERIFIED_LOCAL',verified:true,externalVerified:false,results:results.slice(0,12)};
  }catch(e){return refuse(e?.message==='G4_CONSISTENCY'?'G4_CONSISTENCY':'CONNECTOR_FAILED')}
}

export async function research(topic,connector,scope){if(!Object.prototype.hasOwnProperty.call(TOPICS,topic)||connector?.approved!==true||connector?.costMode!=="NO_EXTRA_CHARGE"||typeof connector.search!=="function")return {status:"NOT_AUTHORIZED",results:[],verified:false};if(connector.kind==='HRB_LOCAL_V1')return localResearch(topic,connector,scope);const hosts=[...new Set(sourcePlan(topic).filter(s=>s.id!=="x").map(s=>s.host))].slice(0,8);try{const raw=await connector.search({query:TOPICS[topic],hosts,limit:12});const results=[],seen=new Set();for(const x of Array.isArray(raw)?raw.slice(0,40):[]){const url=String(x?.url??""),classification=classifyLink(topic,url);if(classification!=="REFERENCE_CANDIDATE"||seen.has(url))continue;seen.add(url);results.push({url,title:String(x?.title??"").slice(0,180),classification});if(results.length===12)break;}return {status:results.length?"REVIEW_REQUIRED":"NO_RESULTS",results,verified:false};}catch{return {status:"CONNECTOR_FAILED",results:[],verified:false};}}

// Immutable local lookup. Do not infer that a linked web page was read or verified.
export function localReferences(topic) {
  if (!Object.hasOwn(TOPICS,topic)) return [];
  return SOURCES.filter(s=>s.authority==='REFERENCE_CANDIDATE' && s.topics.includes(topic)
    && classifyLink(topic,s.url)==='REFERENCE_CANDIDATE')
    .map(s=>({...s,topics:[...s.topics]}));
}
