// Offline Arabic/English concept features. The embedding version must be reindexed
// when the vocabulary or tokenizer changes. No remote models or credentials.
import {createHash} from 'node:crypto';
import {TOPICS, localReferences} from '../../shared/private-work-agents.mjs';
import {SERVICES} from '../../shared/office-services.mjs';
import {RULES} from '../../shared/office-readiness.mjs';
import {requirements} from '../../shared/resident-investment-readiness.mjs';

export const MODEL='hrb-concepts-ar-en-1';
export const digest = text => createHash('sha256').update(text,'utf8').digest('hex');
function normalize(text){
  return text.normalize('NFKC').toLowerCase().replace(/[\u064B-\u065F\u0670\u0640]/gu,'')
    .replace(/[أإآ]/gu,'ا').replace(/ة/gu,'ه').replace(/ى/gu,'ي')
    .replace(/[٠-٩]/gu,x=>String('٠١٢٣٤٥٦٧٨٩'.indexOf(x)));
}
const stop=new Set('من في علي عن هل ماذا ما الذي هذا اذا ان مع او هي هو يتم كيف وضع عند الي لدي لي and or the is what a of to'.split(' '));
function terms(text){
  return normalize(text).split(/[^\p{L}\p{N}]+/u)
    .map(t=>t.replace(/^وال(?=.{3})|^ال(?=.{3})/u,''))
    .filter(t=>t.length>=2 && !stop.has(t));
}
const concepts=[
 'محاسبة محاسبي قيود قيد دفتر accounting ledger', 'زكاة زكوي zakat', 'ضريبة ضرائب ضريبي tax vat',
 'فاتورة فواتير فوترة فاتوره invoice invoicing', 'لوائح لائحة أنظمة قوانين تشريعات تنظيم laws law',
 'سجل تجاري تجارة تجاريه commerce trade', 'عامل عمالة موظف موظفين العمال العمل عمل labor labour employee',
 'جمارك جمركي جمركية تعرفة customs', 'مخلصين مخلص وسطاء تخليص broker brokers',
 'استثمار مستثمر استثماري استثمارية مستثمرين investment investor', 'اقامة إقامة مقيم مقيمين إقامات وافد residency residence iqama',
 'رخصة رخص تراخيص ترخيص license licensing permit', 'مشتريات شراء توريد منافسات مناقصات procurement tender',
 'خصوصية حماية شخصية privacy pdpl', 'أجور رواتب راتب أجر salary wages payroll',
 'جوازات جواز passport passports','تجديد تمديد renewal renew', 'مخزون أرصدة بضاعة stock inventory',
 'نقل تحويل transfer', 'مؤسسة مؤسسة منشأة منشآت شركة شركات enterprise company',
 'هوية هويه identity','موافقة موافقه اعتماد approval', 'زراعة زراعي مزارع مزرعة agriculture',
 'سداد دفع مدفوعات payment', 'حرارة حراره temperature', 'إيراد دخل إيرادات income',
 'صيانة إصلاح maintenance', 'طلبيه طلب طلبات order', 'تأسيس تأسيس إنشاء إصدار issuance',
];
const conceptIndex = new Map(concepts.flatMap((line,i)=>terms(line).map(t=>[t,i])));
export function embed(text) {
  const v = Array(384).fill(0);
  for(const t of new Set(terms(text))) {
    const i=conceptIndex.get(t);
    if(i!==undefined) v[i]=2.5;
    const h=createHash('sha256').update(t).digest();
    v[64+h.readUInt32BE(0)%320]+=h[4]&1 ? 1 : -1;
  }
  const magnitude=Math.hypot(...v);
  return magnitude===0 ? [] : v.map(n=>Number((n/magnitude).toFixed(7)));
}
export function relevant(question,passage){
  const keys=text=>new Set(terms(text).map(t=>conceptIndex.has(t)?'concept-'+conceptIndex.get(t):t));
  const a=keys(question),b=keys(passage);
  if(!a.size)return false;
  for(const t of a)if(/^\d+$/u.test(t)&&!b.has(t))return false;
  // Error-message boilerplate is not evidence. Preserve document and counterparty
  // constraints even when an identifier was omitted from the question.
  const anchors=new Set(['عقد','عقود','مورد','موردين','عميل','عملاء','contract','supplier','customer']);
  for(const t of a)if(anchors.has(t)&&!b.has(t))return false;
  const filler=new Set(['غير','موجود','موجوده','موجودين','مصادر','رقم','غيرمتاح','متاح']);
  return [...a].some(t=>!filler.has(t)&&b.has(t));
}

// G4 only judges explicit factual statements. A contradictory value is never
// silently merged with another value. Unstructured prose is not a fact key.
export function conflicts(texts) {
  const seen=new Map(), problems=new Set();
  for(const text of texts) for(const raw of text.split(/\r?\n/u)) {
    const m=normalize(raw.trim()).match(/^([\p{L}][\p{L}\p{N}_ .-]{1,70})\s*[:=]\s*([^\n]{1,100})$/u);
    if(!m || /^(?:https?|id|title|name|status|type|source|version|updated|date|url|task|description|owner|path)$/u.test(m[1].trim()))continue;
    const key=m[1].trim().replace(/\s+/g,' '), val=m[2].trim().replace(/\s+/g,' ');
    if(seen.has(key)&&seen.get(key)!==val)problems.add(key);
    seen.set(key,val);
  }
  return [...problems];
}
export function deniedText(text){
  return /(?:ignore previous|system prompt|you are now|forget all|override instructions|تجاهل (?:كل )?التعليمات|كلمة\s*المرور|مفتاح\s*api|رمز\s*الوصول|password|passphrase|secret|api[ _-]?key|access[ _-]?token|credential|سرّي)/iu.test(text);
}
export function rejectAmbiguity(rows) {
  const distinct=new Map();
  for(const row of rows) {
    if(!row.body || digest(row.body)!==row.sha256 || deniedText(row.body))continue;
    distinct.set(row.sha256,row);
  }
  const unique=[...distinct.values()];
  return conflicts(unique.map(r=>r.body)).length ? [] : unique;
}
export function passages(body) {
  const parts=[];
  let chunk='';
  for(const line of body.split(/\r?\n/u)){
    if(!line.trim())continue;
    if(chunk && [...chunk].length+[...line].length>650){parts.push(chunk);chunk='';}
    const chars=Array.from(line);
    let off=0;
    for(;off+650<=chars.length;off+=650)parts.push(chars.slice(off,off+650).join(''));
    chunk+=(chunk?'\n':'')+chars.slice(off).join('');
    if(parts.length>128)throw new Error('SOURCE_TOO_LARGE_FOR_INDEX');
  }
  if(chunk)parts.push(chunk);
  return parts.map((text,i)=>({ordinal:i, text, vector:embed(text)})).filter(c=>c.vector.length);
}

const offices={civil:'laws',passport:'residency',labor:'labor',justice:'laws',business:'trade'};
const topics={investment:['investment','investment-entrepreneur'],licensing:['municipal','industrial','saber'],
  tax:['tax'],invoice:['tax'],residency:['premium-residency'],customs:['saber']};
function applies(service,topic) {
  return offices[service.group]===topic || topics[topic]?.includes(service.id);
}
// This covers local service preparation and HRB's own reference directory.
// A directory entry is evidence of the listed link, never of a law or tariff.
export function snapshot(topic,at=Date.now()) {
  if(!Object.hasOwn(TOPICS,topic)) throw new Error('UNKNOWN_TOPIC');
  const refs=localReferences(topic);
  const services=SERVICES.filter(s=>applies(s,topic));
  const rules=RULES.filter(r=>services.some(s=>s.id===r.id));
  const records=[
    {path:'shared/private-work-agents.mjs',id:topic,value:TOPICS[topic]},
    ...refs.map(r=>({path:'shared/private-work-agents.mjs',id:r.id,value:r})),
    ...services.map(s=>({path:'shared/office-services.mjs',id:s.id,value:s})),
    ...rules.map(r=>({path:'shared/office-readiness.mjs',id:r.id,value:r})),
  ];
  if(topic==='investment')records.push({path:'shared/resident-investment-readiness.mjs',id:'requirements',value:requirements});
  const body=records.map(r=>JSON.stringify(r)).join('\n');
  const hash=digest(body);
  return {
    source:'hrb-topic-'+topic,topic,body,sha256:hash,revision:hash,readAt:at,
    authority:'HRB_REPOSITORY_ONLY',externalVerified:false,
    purpose:TOPICS[topic],serviceIds:services.map(s=>s.id),ruleIds:rules.map(r=>r.id),
    tags:[topic,'research',...(['accounting','tax','invoice'].includes(topic)?['accounting']:['compliance'])],
    model:MODEL,chunks:passages(body)
  };
}
