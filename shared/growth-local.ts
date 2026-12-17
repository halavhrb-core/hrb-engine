import { assertContentArtifacts, type ContentArtifact } from "./content-production.ts";
import type { AiBusinessServiceDefinition } from "./ai-business-services.ts";

// Each study measures one declared indicator, never an inferred market forecast.
export const indicators: Record<string, readonly [string, string, string, "percent" | "per" | "difference" | "growth"]> = {
  "market-area-study": ["طلبات المنطقة", "إجمالي الطلبات", "حصة المنطقة", "percent"],
  "customer-study": ["عملاء الشريحة", "جميع العملاء", "حصة الشريحة", "percent"],
  "market-competition-study": ["سعرنا", "سعر المنافس لنفس الوحدة", "فرق السعر عن المنافس", "difference"],
  "feasibility-study": ["تكاليف التشغيل الثابتة", "مساهمة الوحدة بعد تكلفتها المتغيرة", "وحدات تغطية التكاليف الثابتة", "per"],
  "expansion-feasibility": ["تكلفة افتتاح الفرع", "الفائض الشهري المفترض", "أشهر استرداد التكلفة وفق الافتراض", "per"],
  "dead-stock-recovery": ["قيمة المخزون الراكد", "إجمالي قيمة المخزون", "حصة الراكد", "percent"],
  "supplier-price-search": ["إجمالي العرض بالشحن", "الكمية", "تكلفة الوحدة الواصلة", "per"],
  "pricing-benchmark": ["سعر البيع", "السعر المرجعي للوحدة نفسها", "فرق السعر عن المرجع", "difference"],
  "customer-acquisition": ["تكلفة الاكتساب", "العملاء الجدد", "تكلفة اكتساب عميل", "per"],
  "customer-retention": ["عملاء البداية المستمرون", "عملاء بداية الفترة", "الاحتفاظ بالعملاء", "percent"],
  "lead-generation": ["الفرص المؤهلة", "الاستفسارات", "نسبة التأهيل", "percent"],
  "growth-plan": ["قيمة الفترة الحالية", "قيمة الفترة السابقة", "تغير المؤشر", "growth"],
  "seo-local-presence": ["نقرات الظهور المحلي", "مرات الظهور المحلي", "نسبة النقر", "percent"],
  "product-assortment": ["الوحدات المباعة", "الوحدات المتاحة خلال الفترة", "نسبة التصريف", "percent"],
  "technology-improvement": ["دقائق العمل قبل التغيير", "دقائق العمل بعد التغيير", "الدقائق الموفرة لكل عملية", "difference"],
  "influencer-partnership-discovery": ["التكلفة المقترحة", "النقرات الموثقة", "تكلفة النقرة وفق العرض", "per"],
};

type Facts = Record<string, string>;
const templates: Record<string, (f: Facts) => string> = {
  "brand-identity": f => `هوية العلامة\nمرجع الرسالة «${f.brand_context}»\nالهدف «${f.objective}»\nنخاطب ${f.target_audience || "الجمهور المستهدف"} بعبارات مباشرة. نضع اسم العلامة أولاً، ثم الفائدة الموثقة، ثم دعوة للاستفسار.`,
  "article-content": f => `ما الذي ينبغي أن تعرفه قبل اختيار الخدمة؟\n\nعندما تبحث عن «${f.brand_context}»، حدّد أولاً ما تريد الوصول إليه. لنفترض أن غايتك «${f.objective}». اكتب ما تحتاجه بصورة واضحة، ثم اطلب وصفاً لما ستستلمه وكيف يمكنك التحقق منه عند التسليم.\n\nقارن العروض على أساس النطاق نفسه. اسأل عن المدة وما يدخل في السعر وما يتطلب موافقة إضافية. احتفظ بنسخة مكتوبة من الشروط وتأكد من معرفة الجهة التي ستتواصل معها عند الحاجة إلى تعديل.\n\nقبل أن تقرر، اذكر أولويتك واسأل عن مثال موثّق يلائمها. أرسل استفسارك مع التفاصيل الضرورية فقط، وتجنب إرسال بيانات خاصة عبر التعليقات العامة.`,
  "ad-creative": f => `هل تبحث عن «${f.brand_context}»؟\nهدفك «${f.objective}». أخبرنا بما يهمك واطلب تفاصيل الخدمة ومدتها وشروطها قبل اتخاذ القرار. راسلنا للاستفسار.`,
  "content-calendar": f => `خطة أسبوعية إلى ${f.target_audience}\nالأحد | تعريف بالعرض «${f.offer}»\nالثلاثاء | إجابة عن سؤال متكرر حول متطلبات الاستفادة\nالخميس | دعوة للاستفسار ومراجعة الردود\nمؤشر القياس هو عدد الاستفسارات المؤهلة.`,
  "social-media-management": f => `محور المحتوى «${f.offer}»\nالجمهور «${f.target_audience}»\nاجمع الأسئلة حسب الموضوع، وأحِل أسئلة الأسعار إلى مسؤول العرض. راجع الردود قبل نشرها. في نهاية الأسبوع سجّل الأسئلة التي لم تحصل على إجابة.`,
  "image-creative": f => `موجز تصميم صورة\nضع «${f.brand_context}» في الثلث العلوي بخط واضح. اجعل «${f.objective}» الرسالة الرئيسية وخصّص أسفل التصميم لدعوة الاستفسار. استخدم صوراً مأذوناً بها فقط.`,
  "video-creative": f => `٠–٥ ثوانٍ | تظهر العبارة «${f.brand_context}»\n٥–١٥ ثانية | عرض بصري للهدف «${f.objective}» دون وعود غير موثقة\n١٥–٢٠ ثانية | تعليق صوتي «تواصل معنا لمعرفة التفاصيل».`,
  "automation-design": f => `عند ورود «${f.process}» افحص اكتمال البيانات. احفظ مرجعاً للطلب وقارن به كل إعادة محاولة. أحِل الحالات الخارجة عن «${f.approval_limits || "نطاق الاعتماد المحدد"}» للمراجعة. عند تعذر التنفيذ احتفظ بسبب الفشل ولا تنشئ طلباً ثانياً.`,
  "reputation-management": f => `قنوات المتابعة «${f.channels}»\nرد مقترح للمراجعة\nشكراً لتوضيح تجربتك. نود متابعة الموضوع ومعرفة تفاصيله. يرجى مشاركة مرجع الطلب على قناة الدعم الخاصة دون نشر معلومات شخصية هنا.`,
  "customer-survey": f => `استبيان لشريحة «${f.customer_segment}» حول «${f.business_goal}»\n١. ما درجة رضاك من ١ إلى ٥؟\n٢. ما السبب الأهم لاختيارك هذا التقييم؟\n٣. ما التحسين الذي سيجعل تجربتك أسهل؟`,
  "sales-script": f => `رسالة موجهة إلى «${f.customer_segment}»\nمرحباً، هل يناسبك الحديث عن «${f.business_goal}»؟ ما النتيجة الأهم لك؟ هل تود أن نرسل شرحاً مكتوباً للخيارات؟ لن نتابع التواصل دون موافقتك.`,
};

function hundredths(s: string): number {
  const value = s.replace(/[٠-٩]/g, c => String("٠١٢٣٤٥٦٧٨٩".indexOf(c))).replace("٫", ".");
  if (!/^\d{1,9}(?:\.\d{1,2})?$/.test(value)) throw Error("VALUE");
  return Math.round(Number(value) * 100);
}

export function localMode(service: AiBusinessServiceDefinition) {
  switch (service.executionPolicy) {
    case "READ_ONLY_ANALYSIS": return "OPINION";
    case "INTERNAL_ARTIFACT": return "PREPARE";
    case "APPROVAL_GATED_EXTERNAL_EFFECT": return "EXECUTE";
    default: throw Error("POLICY");
  }
}

export function prepareLocal(service: AiBusinessServiceDefinition, facts: Facts, objective: string) {
  if (objective.trim().length < 3 || service.inputFields.some(field => field.required &&
      (!Object.hasOwn(facts, field.key) || !facts[field.key]?.trim()))) throw Error("FIELDS");
  const mode = localMode(service);
  const approvalRequired = mode === "EXECUTE";
  const result = {
    status: "READY" as const, summary: service.labelAr, recommendation: "",
    steps: [] as string[], evidence_gaps: [] as string[], required_inputs: [] as string[],
    metrics: [] as { label: string; value: string }[],
    artifacts: [] as { kind: string; title: string; body: string; channel: string; reviewStatus: "DRAFT_REQUIRES_REVIEW" }[],
    proposed_actions: [] as { action: string; external_effect: boolean }[],
    localOnly: true, dispatched: false,
  };
  if (mode === "OPINION") {
    const [left, right, metric, kind] = indicators[service.id];
    if (!facts.evidence?.trim() || !facts.period?.trim()) throw Error("EVIDENCE");
    const a = hundredths(facts.left || ""), b = hundredths(facts.right || "");
    if ((kind !== "difference" && b === 0) || (kind === "percent" && a > b)) throw Error("RANGE");
    if (["market-area-study","customer-study","customer-retention","lead-generation","seo-local-presence","product-assortment"].includes(service.id) &&
       (a % 100 || b % 100)) throw Error("COUNT");
    if (["customer-acquisition", "influencer-partnership-discovery"].includes(service.id) && b % 100) throw Error("COUNT");
    const raw = kind === "growth" ? (a-b)*100/b : kind === "difference" ? (a-b)/100 : kind === "percent" ? a*100/b : a/b;
    const value = service.id === "feasibility-study" ? String(Math.ceil(raw)) :
      raw.toFixed(2) + (kind === "percent" || kind === "growth" ? "%" : "");
    result.summary = `${metric} | ${value}`;
    result.metrics = [{label:left,value:facts.left},{label:right,value:facts.right},
      {label:"الفترة",value:facts.period},{label:"المرجع المدخل",value:facts.evidence}];
    result.recommendation = "هذا مؤشر أولي محسوب من مدخلاتك. تحقق من تطابق نطاق المقارنة والوحدة والفترة قبل اعتماد أي قرار.";
    result.steps = [`الهدف «${objective}»`, "كرّر القياس على فترة مماثلة وقارن النتيجتين."];
  } else if (mode === "PREPARE") {
    const render = templates[service.id];
    if (!render) throw Error("TEMPLATE");
    const kind = service.id === "article-content" ? "ARTICLE" : service.id === "ad-creative" ? "AD_COPY" :
      service.id === "video-creative" ? "VIDEO_SCRIPT" : "TEXT_BRIEF";
    result.artifacts.push({kind, title:service.labelAr, body:render(facts), channel:"محلي",reviewStatus:"DRAFT_REQUIRES_REVIEW"});
    result.recommendation = "راجع المسودة النصية قبل الاستخدام. موجز التصميم والسيناريو لا ينتجان ملف صورة أو فيديو.";
  } else {
    if (service.id === "social-media-publishing") {
      result.artifacts.push({
        kind:"SOCIAL_POST",title:service.labelAr,channel:"محلي",reviewStatus:"DRAFT_REQUIRES_REVIEW",
        body:`إلى ${facts.target_audience}، هل تودون معرفة المزيد عن «${facts.offer}»؟ أرسلوا استفساراتكم عبر القناة الخاصة واطلبوا تفاصيل العرض وشروط الاستفادة قبل اتخاذ القرار.`,
      });
    }
    result.summary = `استلام طلب «${service.labelAr}» للمراجعة`;
    result.recommendation = "لم يحدث إرسال أو نشر أو إنفاق. يتطلب الطلب اعتماداً منفصلاً ثم إثبات تنفيذ من الجهة المعنية.";
    result.steps = [objective, "تحقق من النطاق والمستلم وحق استخدام المحتوى قبل الاعتماد."];
    result.proposed_actions.push({action:service.labelAr,external_effect:true});
  }
  const editorial = result.artifacts.filter((item): item is ContentArtifact =>
    item.kind === "ARTICLE" || item.kind === "AD_COPY" || item.kind === "VIDEO_SCRIPT" || item.kind === "SOCIAL_POST");
  assertContentArtifacts(service.id, mode, result.status, editorial);
  const status = approvalRequired ? "AWAITING_APPROVAL" : mode === "PREPARE" ? "PREPARED_INTERNAL" : "COMPLETED_READ_ONLY";
  return {mode, status, approvalRequired, result};
}

// Local guide only. Never stores, transmits or executes the customer's words.
export function matchLocalServices<T extends Pick<AiBusinessServiceDefinition, "labelAr" | "descriptionAr">>(
  services: readonly T[], question: string,
): T[] {
  const normalize = (s:string) => s.normalize("NFKC").toLowerCase().replace(/[ً-ْـ]/g,"")
    .replace(/[أإآ]/g,"ا").replace(/ة/g,"ه").replace(/ى/g,"ي").replace(/[^\p{L}\d]+/gu," ").trim();
  if (!question.trim()) return [...services];
  const tokens = [...new Set(normalize(question).split(" ").filter(q => q.length > 2 &&
    !["اريد","ممكن","احتاج","عندي","ابغي","ابي","ابغى","خدمه"].includes(q)))];
  if (!tokens.length) return [];
  return services.map(service => ({service, score: tokens.reduce((score, word) =>
    score + (normalize(service.labelAr).includes(word) ? 3 : normalize(service.descriptionAr).includes(word) ? 1 : 0), 0)}))
    .filter(x => x.score > 0).sort((a,b) => b.score - a.score).map(x => x.service);
}
